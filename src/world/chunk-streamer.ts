/**
 * Chunk streaming: the records, the worker jobs and the per-frame time slice.
 *
 * Uploads are nearest first and stop when the slice is spent, so a still camera
 * fills the ring fast and a moving one does not hitch.
 */

import { CHUNK_SIZE, type ChunkData, type Renderer } from '../contracts';
import { ChunkWorkerPool } from '../workers/chunk-worker-pool';
import { applyEditsInChunk, type EditMap } from './chunk-edits';
import { fillRing, type RingProfile } from './chunk-loading';
import {
  countReady,
  countRing,
  createRecord,
  generateCandidates,
  keyOf,
  meshCandidates,
  neighboursOf,
  readyWithNeighbours,
  type ChunkRecord,
} from './chunk-stream';
import { enqueue, flushUploads, type UploadJob } from './chunk-upload';

/** How many times a stage is kept for the slowest-five report. */
const TOP = 5;

/** The slowest few of a list, largest first. */
function keep(times: number[], ms: number): void {
  times.push(ms);
}

function slowest(times: number[]): number[] {
  return [...times].sort((a, b) => b - a).slice(0, TOP);
}

export interface StreamStats {
  loaded: number;
  rendered: number;
  generating: number;
  meshing: number;
}

/** Milliseconds of chunk work a normal frame may spend. */
const FRAME_BUDGET_MS = 8;

export class ChunkStreamer {
  readonly records = new Map<string, ChunkRecord>();
  private readonly uploads: UploadJob[] = [];
  private readonly maxGenerate: number;
  private readonly maxMesh: number;
  private generatingCount = 0;
  private meshingCount = 0;
  private renderDistance = 4;
  private disposed = false;
  private overBudget = false;
  private centerX = 0;
  private centerZ = 0;
  private readonly generateTimes: number[] = [];
  private readonly meshTimes: number[] = [];
  private readonly uploadTimes: number[] = [];

  constructor(
    private readonly pool: ChunkWorkerPool,
    private readonly renderer: Renderer,
    private readonly seed: number,
    private readonly pendingEdits: EditMap,
    renderDistance = 4,
  ) {
    // More columns in flight than workers keeps every worker busy and hides a
    // slow reply behind the others, which is what a reload waits on.
    this.maxGenerate = Math.max(6, pool.workerCount * 4);
    this.maxMesh = Math.max(6, pool.workerCount * 4);
    this.renderDistance = renderDistance;
  }

  get stats(): StreamStats {
    let loaded = 0;
    let rendered = 0;
    for (const record of this.records.values()) {
      if (record.data) loaded += 1;
      if (record.handle) rendered += 1;
    }
    return { loaded, rendered, generating: this.generatingCount, meshing: this.meshingCount };
  }

  get radius(): number {
    return this.renderDistance;
  }

  setRenderDistance(radius: number): void {
    this.renderDistance = Math.max(2, Math.min(14, Math.round(radius)));
  }

  isDisposed(): boolean {
    return this.disposed;
  }

  /**
   * One frame of streaming inside a time slice. Nearest columns first.
   * A loading slice passes a bigger upload cap so uploads batch up.
   */
  update(worldX: number, worldZ: number, budgetMs = FRAME_BUDGET_MS, uploadCap?: number): void {
    if (this.disposed) return;
    const started = performance.now();
    this.centerX = Math.floor(worldX / CHUNK_SIZE);
    this.centerZ = Math.floor(worldZ / CHUNK_SIZE);
    const radius = this.renderDistance;

    this.prune(radius + 2);
    for (const cell of generateCandidates(this.records, this.centerX, this.centerZ, radius + 1)) {
      if (this.generatingCount >= this.maxGenerate) break;
      this.startGenerate(cell.cx, cell.cz);
    }
    for (const cell of meshCandidates(this.records, this.centerX, this.centerZ, radius, (r) =>
      readyWithNeighbours(this.records, r),
    )) {
      if (this.meshingCount >= this.maxMesh) break;
      this.startMesh(cell.record);
    }

    // A frame already over its slice uploads one chunk only, so a slow frame
    // never snowballs into a longer one.
    const cap = uploadCap ?? (this.overBudget ? 1 : Number.POSITIVE_INFINITY);
    flushUploads(
      this.renderer,
      this.uploads,
      this.records,
      this.centerX,
      this.centerZ,
      started + budgetMs,
      cap,
      (ms) => keep(this.uploadTimes, ms),
    );
    this.overBudget = performance.now() - started > budgetMs;
  }

  readyCount(radius: number): number {
    return countReady(this.records, this.centerX, this.centerZ, radius);
  }

  ringTotal(radius: number): number {
    return countRing(radius);
  }

  /** The load phase: the whole ring, built before the first playable frame. */
  async ensureReady(
    worldX: number,
    worldZ: number,
    radius: number,
    onProgress: (progress: number, ready: number, total: number) => void,
  ): Promise<void> {
    this.centerX = Math.floor(worldX / CHUNK_SIZE);
    this.centerZ = Math.floor(worldZ / CHUNK_SIZE);
    // Build the preset's ring, not a smaller one: the caller often asks for the
    // minimum it can play in, and a player must not see the rest fill in.
    const wanted = Math.max(radius, this.renderDistance);
    await fillRing(this, worldX, worldZ, wanted, onProgress);
  }

  /** The slowest five columns per stage, for the loading screen's report. */
  profile(): RingProfile {
    return {
      generate: slowest(this.generateTimes),
      mesh: slowest(this.meshTimes),
      upload: slowest(this.uploadTimes),
      queue: this.uploads.length,
    };
  }

  dispose(): void {
    this.disposed = true;
    for (const record of this.records.values()) {
      if (record.handle) this.renderer.removeChunk(record.handle);
    }
    this.records.clear();
    this.uploads.length = 0;
  }

  private startGenerate(cx: number, cz: number): void {
    const started = performance.now();
    const key = keyOf(cx, cz);
    let record = this.records.get(key);
    if (!record) {
      record = createRecord(cx, cz);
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
        applyEditsInChunk(this.records, this.pendingEdits, cx, cz);
        keep(this.generateTimes, performance.now() - started);
      })
      .catch((error) => {
        console.error('Chunk generation failed', error);
        record!.generating = false;
        this.generatingCount -= 1;
      });
  }

  private startMesh(record: ChunkRecord): void {
    if (!record.data || record.meshing) return;
    const data: ChunkData = record.data;
    record.meshing = true;
    record.forceRelight = false;
    const started = performance.now();
    this.meshingCount += 1;
    // Always relight from the 3x3 neighbourhood so borders agree.
    this.pool
      .mesh(data, neighboursOf(this.records, record), true)
      .then((mesh) => {
        record!.meshing = false;
        this.meshingCount -= 1;
        if (this.disposed) return;
        keep(this.meshTimes, performance.now() - started);
        enqueue(this.uploads, record!, mesh);
      })
      .catch((error) => {
        console.error('Chunk meshing failed', error);
        record!.meshing = false;
        this.meshingCount -= 1;
      });
  }

  private prune(keepRadius: number): void {
    for (const [key, record] of this.records) {
      if (record.generating || record.meshing) continue;
      const dx = record.cx - this.centerX;
      const dz = record.cz - this.centerZ;
      if (dx * dx + dz * dz <= keepRadius * keepRadius + keepRadius) continue;
      if (record.handle) this.renderer.removeChunk(record.handle);
      this.records.delete(key);
    }
  }
}
