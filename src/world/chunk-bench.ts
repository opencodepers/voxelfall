/**
 * Timing hooks for the chunk generator.
 *
 * Off by default, so play costs nothing but a boolean check. A tool turns it on
 * with `setBenchChunks(true)` to get a stage split and the slowest columns.
 */

export interface ChunkStages {
  height: number;
  caves: number;
  build: number;
  structures: number;
  trees: number;
  vegetation: number;
}

/** Total milliseconds per stage since the last reset, in bench mode only. */
export const chunkStages: ChunkStages = {
  height: 0,
  caves: 0,
  build: 0,
  structures: 0,
  trees: 0,
  vegetation: 0,
};

export interface SlowColumn {
  x: number;
  z: number;
  ms: number;
}

/** The ten slowest columns seen since the last reset. */
export const slowColumns: SlowColumn[] = [];

let enabled = false;

export function benchEnabled(): boolean {
  return enabled;
}

export function setBenchChunks(on: boolean): void {
  enabled = on;
  for (const key of Object.keys(chunkStages) as (keyof ChunkStages)[]) chunkStages[key] = 0;
  slowColumns.length = 0;
}

/** A start stamp, or 0 when the bench is off. */
export function mark(): number {
  return enabled ? performance.now() : 0;
}

export function addStage(key: keyof ChunkStages, since: number): void {
  if (enabled) chunkStages[key] += performance.now() - since;
}

/** Keeps the ten slowest columns, cheapest possible insert. */
export function recordColumn(x: number, z: number, ms: number): void {
  if (!enabled) return;
  if (slowColumns.length === 10 && ms <= slowColumns[9].ms) return;
  slowColumns.push({ x, z, ms });
  slowColumns.sort((a, b) => b.ms - a.ms);
  if (slowColumns.length > 10) slowColumns.length = 10;
}
