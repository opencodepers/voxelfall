/**
 * The chunk manager a player and the app talk to: block access, player edits,
 * the load phase and the streaming settings. The ring work itself lives in
 * `chunk-streamer.ts`, so this file stays small.
 */

import type { BlockId, QualityPreset, Renderer } from '../contracts';
import { ChunkWorkerPool } from '../workers/chunk-worker-pool';
import {
  applyEditsInChunk,
  clearSpawnIn,
  getBlockIn,
  isLoadedIn,
  setBlockIn,
  surfaceIn,
  type EditMap,
} from './chunk-edits';
import { ChunkStreamer, type StreamStats } from './chunk-streamer';
import type { ChunkRecord } from './chunk-stream';

export class ChunkManager {
  private readonly streamer: ChunkStreamer;
  private readonly edits: EditMap = new Map();
  private readonly pendingEdits: EditMap = new Map();

  constructor(pool: ChunkWorkerPool, renderer: Renderer, seed: number, renderDistance = 4) {
    this.streamer = new ChunkStreamer(pool, renderer, seed, this.pendingEdits, renderDistance);
  }

  get stats(): StreamStats {
    return this.streamer.stats;
  }

  get radius(): number {
    return this.streamer.radius;
  }

  get records(): ReadonlyMap<string, ChunkRecord> {
    return this.streamer.records;
  }

  setRenderDistance(radius: number): void {
    this.streamer.setRenderDistance(radius);
  }

  update(worldX: number, worldZ: number, budgetMs?: number): void {
    this.streamer.update(worldX, worldZ, budgetMs);
  }

  readyCount(radius: number): number {
    return this.streamer.readyCount(radius);
  }

  ringTotal(radius: number): number {
    return this.streamer.ringTotal(radius);
  }

  /** The load phase: the whole ring, built before the first playable frame. */
  ensureReady(
    worldX: number,
    worldZ: number,
    radius: number,
    onProgress: (progress: number, ready: number, total: number) => void,
  ): Promise<void> {
    return this.streamer.ensureReady(worldX, worldZ, radius, onProgress);
  }

  getBlock(worldX: number, worldY: number, worldZ: number): BlockId {
    return getBlockIn(this.streamer.records, worldX, worldY, worldZ);
  }

  /** The loader's own ring: stage, columns done and the ring counters. */
  ringState(): ReturnType<ChunkStreamer['ringState']> {
    return this.streamer.ringState();
  }

  isChunkLoaded(worldX: number, worldZ: number): boolean {
    return isLoadedIn(this.streamer.records, worldX, worldZ);
  }

  setBlock(worldX: number, worldY: number, worldZ: number, blockId: BlockId, remember = true): boolean {
    return setBlockIn(this.streamer.records, this.edits, worldX, worldY, worldZ, blockId, remember);
  }

  clearSpawnArea(worldX: number, worldZ: number, surfaceY: number, radius = 2, height = 4): void {
    clearSpawnIn(this.streamer.records, this.edits, worldX, worldZ, surfaceY, radius, height);
  }

  surfaceY(worldX: number, worldZ: number): number {
    return surfaceIn(this.streamer.records, worldX, worldZ);
  }

  getEdits(): Array<[string, BlockId]> {
    return [...this.edits.entries()];
  }

  applyEdits(edits: ReadonlyArray<readonly [string, BlockId]>): void {
    for (const [key, blockId] of edits) {
      this.edits.set(key, blockId);
      this.pendingEdits.set(key, blockId);
      const [x, y, z] = key.split(',').map(Number);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      this.setBlock(x, y, z, blockId, false);
    }
    this.pendingEdits.clear();
    for (const record of this.streamer.records.values()) {
      if (record.data) applyEditsInChunk(this.streamer.records, this.pendingEdits, record.cx, record.cz);
    }
  }

  clearEdits(): void {
    this.edits.clear();
    this.pendingEdits.clear();
  }

  applyQuality(preset: QualityPreset): void {
    if (preset === 'potato') this.setRenderDistance(3);
    else if (preset === 'low') this.setRenderDistance(4);
    else if (preset === 'high') this.setRenderDistance(5);
    else if (preset === 'ultra') this.setRenderDistance(6);
    else this.setRenderDistance(5);
  }

  dispose(): void {
    this.streamer.dispose();
  }
}
