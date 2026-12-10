/**
 * Streams chunk columns around the player. Generation and meshing run in the
 * worker pool; uploads are budgeted per frame so movement does not hitch.
 *
 * A generation ring one chunk wider than the render ring keeps edge chunks from
 * waiting forever on a missing neighbour when meshing.
 */

import {
  CHUNK_HEIGHT,
  CHUNK_SIZE,
  chunkIndex,
  type BlockId,
  type ChunkData,
  type ChunkHandle,
  type ChunkMesh,
  type ChunkNeighbours,
  type QualityPreset,
  type Renderer,
} from '../contracts';
import { BlockIds } from './blocks';
import { ChunkWorkerPool } from '../workers/chunk-worker-pool';

interface ChunkRecord {
  readonly cx: number;
  readonly cz: number;
  data: ChunkData | null;
  handle: ChunkHandle | null;
  generating: boolean;
  meshing: boolean;
  meshedRevision: number;
  forceRelight: boolean;
}

interface UploadJob {
  readonly record: ChunkRecord;
  readonly mesh: ChunkMesh;
}

export interface ChunkManagerStats {
  loaded: number;
  rendered: number;
  generating: number;
  meshing: number;
}

function keyOf(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export class ChunkManager {
  private readonly records = new Map<string, ChunkRecord>();
  private readonly uploads: UploadJob[] = [];
  private readonly maxGenerate: number;
  private readonly maxMesh: number;
  private generatingCount = 0;
  private meshingCount = 0;
  private renderDistance = 4;
  private disposed = false;
  /** Sparse player edits, keyed by world coordinate. Terrain regenerates from the seed. */
  private readonly edits = new Map<string, BlockId>();
  private readonly pendingEdits = new Map<string, BlockId>();

  constructor(
    private readonly pool: ChunkWorkerPool,
    private readonly renderer: Renderer,
    private readonly seed: number,
    renderDistance = 4,
  ) {
    this.maxGenerate = Math.max(3, pool.workerCount * 2);
    this.maxMesh = Math.max(3, pool.workerCount * 2);
    this.renderDistance = renderDistance;
  }

  get stats(): ChunkManagerStats {
    let loaded = 0;
    let rendered = 0;
    for (const record of this.records.values()) {
      if (record.data) loaded += 1;
      if (record.handle) rendered += 1;
    }
    return {
      loaded,
      rendered,
      generating: this.generatingCount,
      meshing: this.meshingCount,
    };
  }

  get radius(): number {
    return this.renderDistance;
  }

  setRenderDistance(radius: number): void {
    this.renderDistance = Math.max(2, Math.min(8, Math.round(radius)));
  }

  update(worldX: number, worldZ: number): void {
    if (this.disposed) return;
    const centerX = Math.floor(worldX / CHUNK_SIZE);
    const centerZ = Math.floor(worldZ / CHUNK_SIZE);
    const renderRadius = this.renderDistance;
    const generateRadius = renderRadius + 1;

    this.prune(centerX, centerZ, generateRadius + 1);

    // Generation: nearest first.
    const candidates: Array<{ cx: number; cz: number; distance: number }> = [];
    for (let dx = -generateRadius; dx <= generateRadius; dx += 1) {
      for (let dz = -generateRadius; dz <= generateRadius; dz += 1) {
        if (dx * dx + dz * dz > generateRadius * generateRadius + generateRadius) continue;
        const cx = centerX + dx;
        const cz = centerZ + dz;
        const record = this.records.get(keyOf(cx, cz));
        if (!record || !record.data) {
          if (!record || !record.generating) candidates.push({ cx, cz, distance: dx * dx + dz * dz });
        }
      }
    }
    candidates.sort((a, b) => a.distance - b.distance);
    for (const candidate of candidates) {
      if (this.generatingCount >= this.maxGenerate) break;
      this.startGenerate(candidate.cx, candidate.cz);
    }

    // Meshing: render ring only, and only when all four neighbours are generated.
    const meshCandidates: Array<{ record: ChunkRecord; distance: number }> = [];
    for (const record of this.records.values()) {
      if (!record.data) continue;
      const dx = record.cx - centerX;
      const dz = record.cz - centerZ;
      if (dx * dx + dz * dz > renderRadius * renderRadius + renderRadius) continue;
      if (record.meshing) continue;
      if (record.meshedRevision === record.data.revision && !record.forceRelight) continue;
      if (!this.neighbourDataReady(record)) continue;
      meshCandidates.push({ record, distance: dx * dx + dz * dz });
    }
    meshCandidates.sort((a, b) => a.distance - b.distance);
    for (const candidate of meshCandidates) {
      if (this.meshingCount >= this.maxMesh) break;
      this.startMesh(candidate.record);
    }

    this.flushUploads(2);
  }

  /** Blocks of a chunk column. Missing chunks read as air. */
  getBlock(worldX: number, worldY: number, worldZ: number): BlockId {
    if (worldY < 0 || worldY >= CHUNK_HEIGHT) return 0;
    const cx = Math.floor(worldX / CHUNK_SIZE);
    const cz = Math.floor(worldZ / CHUNK_SIZE);
    const record = this.records.get(keyOf(cx, cz));
    if (!record?.data) return 0;
    const localX = worldX - cx * CHUNK_SIZE;
    const localZ = worldZ - cz * CHUNK_SIZE;
    return record.data.blocks[chunkIndex(localX, worldY, localZ)] ?? 0;
  }

  isChunkLoaded(worldX: number, worldZ: number): boolean {
    const cx = Math.floor(worldX / CHUNK_SIZE);
    const cz = Math.floor(worldZ / CHUNK_SIZE);
    const record = this.records.get(keyOf(cx, cz));
    return Boolean(record?.data);
  }

  setBlock(worldX: number, worldY: number, worldZ: number, blockId: BlockId, remember = true): boolean {
    if (worldY < 1 || worldY >= CHUNK_HEIGHT) return false;
    const cx = Math.floor(worldX / CHUNK_SIZE);
    const cz = Math.floor(worldZ / CHUNK_SIZE);
    const record = this.records.get(keyOf(cx, cz));
    if (!record?.data) return false;
    const localX = worldX - cx * CHUNK_SIZE;
    const localZ = worldZ - cz * CHUNK_SIZE;
    const index = chunkIndex(localX, worldY, localZ);
    if ((record.data.blocks[index] ?? 0) === blockId) return false;
    record.data.blocks[index] = blockId;
    record.data.revision += 1;
    record.forceRelight = true;
    if (remember) this.edits.set(`${worldX},${worldY},${worldZ}`, blockId);

    // Light can travel up to 15 blocks, so an edit anywhere in a column can
    // touch a neighbour's border light. Relight and remesh all 8 neighbours.
    const dirty = new Set<ChunkRecord>([record]);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        if (dx === 0 && dz === 0) continue;
        this.addNeighbour(dirty, cx + dx, cz + dz);
      }
    }
    for (const dirtyRecord of dirty) {
      if (dirtyRecord.data) dirtyRecord.meshedRevision = -1;
      dirtyRecord.forceRelight = true;
    }
    return true;
  }

  /**
   * Clears a small area above the surface so the player never spawns inside a
   * tree. Wood and leaves are kept: removing only part of a tree would leave
   * the rest of its canopy hanging in the air.
   */
  clearSpawnArea(worldX: number, worldZ: number, surfaceY: number, radius = 2, height = 4): void {
    const keep = new Set<number>([
      BlockIds.timber,
      BlockIds.cherrylog,
      BlockIds.canopy,
      BlockIds.cherryleaves,
      BlockIds.cactus,
    ]);
    for (let dx = -radius; dx <= radius; dx += 1) {
      for (let dz = -radius; dz <= radius; dz += 1) {
        for (let dy = 1; dy <= height; dy += 1) {
          const x = Math.floor(worldX + dx);
          const y = surfaceY + dy;
          const z = Math.floor(worldZ + dz);
          if (keep.has(this.getBlock(x, y, z))) continue;
          this.setBlock(x, y, z, 0, false);
        }
      }
    }
  }

  /** Sparse edits for the save file. */
  getEdits(): Array<[string, BlockId]> {
    return [...this.edits.entries()];
  }

  /** Restore saved edits. Chunks that are not loaded yet get them on generation. */
  applyEdits(edits: ReadonlyArray<readonly [string, BlockId]>): void {
    for (const [key, blockId] of edits) {
      this.edits.set(key, blockId);
      this.pendingEdits.set(key, blockId);
      const parts = key.split(',');
      if (parts.length !== 3) continue;
      const x = Number(parts[0]);
      const y = Number(parts[1]);
      const z = Number(parts[2]);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      this.setBlock(x, y, z, blockId, false);
    }
    this.pendingEdits.clear();
  }

  clearEdits(): void {
    this.edits.clear();
    this.pendingEdits.clear();
  }

  surfaceY(worldX: number, worldZ: number): number {
    for (let y = CHUNK_HEIGHT - 1; y >= 0; y -= 1) {
      if (this.getBlock(worldX, y, worldZ) !== 0) return y;
    }
    return 0;
  }

  /** Wait for the first ring so the game starts on solid, meshed ground. */
  async ensureReady(
    worldX: number,
    worldZ: number,
    radius: number,
    onProgress: (progress: number, ready: number, total: number) => void,
  ): Promise<void> {
    const centerX = Math.floor(worldX / CHUNK_SIZE);
    const centerZ = Math.floor(worldZ / CHUNK_SIZE);
    const total = this.countDesired(centerX, centerZ, radius);
    // Software renderers can take a long time to mesh the first ring. Start once
    // nearly everything is ready and let the last columns stream in.
    const deadline = performance.now() + 60000;

    for (;;) {
      if (this.disposed) return;
      this.update(worldX, worldZ);
      let ready = 0;
      for (let dx = -radius; dx <= radius; dx += 1) {
        for (let dz = -radius; dz <= radius; dz += 1) {
          if (dx * dx + dz * dz > radius * radius + radius) continue;
          const record = this.records.get(keyOf(centerX + dx, centerZ + dz));
          if (record?.data && record.meshedRevision === record.data.revision && !record.meshing) ready += 1;
        }
      }
      onProgress(Math.min(1, ready / Math.max(1, total)), ready, total);
      if (ready >= total) return;
      if (performance.now() > deadline) {
        if (ready >= Math.ceil(total * 0.8)) return;
        throw new Error('World generation timed out. Try a smaller render distance.');
      }
      await new Promise((resolve) => {
        window.setTimeout(resolve, 40);
      });
    }
  }

  applyQuality(preset: QualityPreset): void {
    if (preset === 'potato') this.setRenderDistance(3);
    else if (preset === 'low') this.setRenderDistance(4);
    else if (preset === 'high') this.setRenderDistance(5);
    else if (preset === 'ultra') this.setRenderDistance(6);
    else this.setRenderDistance(5);
  }

  dispose(): void {
    this.disposed = true;
    for (const record of this.records.values()) {
      if (record.handle) this.renderer.removeChunk(record.handle);
    }
    this.records.clear();
    this.uploads.length = 0;
  }

  private countDesired(_centerX: number, _centerZ: number, radius: number): number {
    let total = 0;
    for (let dx = -radius; dx <= radius; dx += 1) {
      for (let dz = -radius; dz <= radius; dz += 1) {
        if (dx * dx + dz * dz > radius * radius + radius) continue;
        total += 1;
      }
    }
    return total;
  }

  private startGenerate(cx: number, cz: number): void {
    const key = keyOf(cx, cz);
    let record = this.records.get(key);
    if (!record) {
      record = { cx, cz, data: null, handle: null, generating: false, meshing: false, meshedRevision: -1, forceRelight: false };
      this.records.set(key, record);
    }
    if (record.generating || record.data) return;
    record.generating = true;
    this.generatingCount += 1;
    this.pool
      .generate(this.seed, cx, 0, cz)
      .then((data) => {
        record!.generating = false;
        this.generatingCount -= 1;
        if (this.disposed) return;
        record!.data = data;
        this.applyPendingEdits(record!.cx, record!.cz);
      })
      .catch((error) => {
        console.error('Chunk generation failed', error);
        record!.generating = false;
        this.generatingCount -= 1;
      });
  }

  private applyPendingEdits(cx: number, cz: number): void {
    if (this.pendingEdits.size === 0) return;
    const record = this.records.get(keyOf(cx, cz));
    if (!record?.data) return;
    const minX = cx * CHUNK_SIZE;
    const minZ = cz * CHUNK_SIZE;
    for (const [key, blockId] of this.pendingEdits) {
      const parts = key.split(',');
      if (parts.length !== 3) continue;
      const x = Number(parts[0]);
      const y = Number(parts[1]);
      const z = Number(parts[2]);
      if (x < minX || x >= minX + CHUNK_SIZE) continue;
      if (z < minZ || z >= minZ + CHUNK_SIZE) continue;
      if (y < 1 || y >= CHUNK_HEIGHT) continue;
      const index = chunkIndex(x - minX, y, z - minZ);
      record.data.blocks[index] = blockId;
      record.data.revision += 1;
      record.forceRelight = true;
      this.pendingEdits.delete(key);
    }
  }

  private startMesh(record: ChunkRecord): void {
    if (!record.data || record.meshing) return;
    const data = record.data;
    record.meshing = true;
    record.forceRelight = false;
    this.meshingCount += 1;
    // Always relight from the 3x3 neighbourhood so borders agree.
    this.pool
      .mesh(data, this.neighboursFor(record), true)
      .then((mesh) => {
        record!.meshing = false;
        this.meshingCount -= 1;
        if (this.disposed) return;
        this.uploads.push({ record: record!, mesh });
      })
      .catch((error) => {
        console.error('Chunk meshing failed', error);
        record!.meshing = false;
        this.meshingCount -= 1;
      });
  }

  private flushUploads(limit: number): void {
    let uploaded = 0;
    while (uploaded < limit && this.uploads.length > 0) {
      const job = this.uploads.shift();
      if (!job) break;
      const record = job.record;
      if (!record.data || !this.records.has(keyOf(record.cx, record.cz))) continue;
      if (record.handle) {
        this.renderer.removeChunk(record.handle);
        record.handle = null;
      }
      if (job.mesh.triangleCount > 0) {
        record.handle = this.renderer.uploadChunk(job.mesh);
      }
      record.meshedRevision = record.data.revision;
      uploaded += 1;
    }
  }

  private prune(centerX: number, centerZ: number, keepRadius: number): void {
    for (const [key, record] of this.records) {
      if (record.generating || record.meshing) continue;
      const dx = record.cx - centerX;
      const dz = record.cz - centerZ;
      if (dx * dx + dz * dz <= keepRadius * keepRadius + keepRadius) continue;
      if (record.handle) this.renderer.removeChunk(record.handle);
      this.records.delete(key);
    }
  }

  private addNeighbour(set: Set<ChunkRecord>, cx: number, cz: number): void {
    const neighbour = this.records.get(keyOf(cx, cz));
    if (neighbour?.data) set.add(neighbour);
  }

  private neighbourDataReady(record: ChunkRecord): boolean {
    return (
      Boolean(this.records.get(keyOf(record.cx - 1, record.cz))?.data) &&
      Boolean(this.records.get(keyOf(record.cx + 1, record.cz))?.data) &&
      Boolean(this.records.get(keyOf(record.cx, record.cz - 1))?.data) &&
      Boolean(this.records.get(keyOf(record.cx, record.cz + 1))?.data)
    );
  }

  private neighboursFor(record: ChunkRecord): ChunkNeighbours {
    const neighbours: ChunkNeighbours = {};
    const east = this.records.get(keyOf(record.cx + 1, record.cz))?.data;
    const west = this.records.get(keyOf(record.cx - 1, record.cz))?.data;
    const north = this.records.get(keyOf(record.cx, record.cz - 1))?.data;
    const south = this.records.get(keyOf(record.cx, record.cz + 1))?.data;
    if (east) neighbours.east = east;
    if (west) neighbours.west = west;
    if (north) neighbours.north = north;
    if (south) neighbours.south = south;
    const northEast = this.records.get(keyOf(record.cx + 1, record.cz - 1))?.data;
    const northWest = this.records.get(keyOf(record.cx - 1, record.cz - 1))?.data;
    const southEast = this.records.get(keyOf(record.cx + 1, record.cz + 1))?.data;
    const southWest = this.records.get(keyOf(record.cx - 1, record.cz + 1))?.data;
    if (northEast) neighbours.northEast = northEast;
    if (northWest) neighbours.northWest = northWest;
    if (southEast) neighbours.southEast = southEast;
    if (southWest) neighbours.southWest = southWest;
    return neighbours;
  }
}
