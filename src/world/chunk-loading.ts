/**
 * The load phase: fill and build the whole ring before the first playable
 * frame, in small slices, so a player never sees the world fill in.
 */

/** What the loader needs from the chunk streamer. */
export interface RingSource {
  isDisposed(): boolean;
  update(worldX: number, worldZ: number, budgetMs?: number): void;
  readyCount(radius: number): number;
  ringTotal(radius: number): number;
}

/** Milliseconds of work one loading slice may spend. */
const SLICE_MS = 30;
/** A ring that is nearly ready is enough: the rest streams in after the start. */
const ENOUGH = 0.98;

export async function fillRing(
  source: RingSource,
  worldX: number,
  worldZ: number,
  radius: number,
  onProgress: (progress: number, ready: number, total: number) => void,
): Promise<void> {
  const total = source.ringTotal(radius);
  onProgress(0, 0, total);
  const enough = Math.ceil(total * ENOUGH);
  for (;;) {
    if (source.isDisposed()) return;
    source.update(worldX, worldZ, SLICE_MS);
    const ready = source.readyCount(radius);
    onProgress(Math.min(1, ready / Math.max(1, total)), ready, total);
    if (ready >= enough) return;
    await new Promise((resolve) => {
      window.setTimeout(resolve, 0);
    });
  }
}
