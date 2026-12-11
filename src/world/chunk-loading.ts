/**
 * The load phase: fill and build the whole ring before the first playable
 * frame, in small slices, so a player never sees the world fill in.
 */

/** One ring's totals, in milliseconds, plus its column count and workers. */
export interface RingProfile {
  columns: number;
  generateMs: number;
  meshMs: number;
  uploadMs: number;
  queue: number;
  workers: number;
}

/** What the loader needs from the chunk streamer. */
export interface RingSource {
  isDisposed(): boolean;
  update(worldX: number, worldZ: number, budgetMs?: number, uploadCap?: number): void;
  readyCount(radius: number): number;
  ringTotal(radius: number): number;
  profile?(): RingProfile;
}

/**
 * Milliseconds of work one loading slice may spend. A loading screen has no
 * frame to miss, so the slice is longer than a playing frame's slice and each
 * slice also uploads a small batch instead of one column.
 */
const SLICE_MS = 60;
/** Uploads per loading slice: enough to amortise a GL upload, enough to yield. */
const UPLOAD_CAP = 8;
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
  const began = performance.now();
  onProgress(0, 0, total);
  const enough = Math.ceil(total * ENOUGH);
  for (;;) {
    if (source.isDisposed()) return;
    source.update(worldX, worldZ, SLICE_MS, UPLOAD_CAP);
    const ready = source.readyCount(radius);
    onProgress(Math.min(1, ready / Math.max(1, total)), ready, total);
    if (ready >= enough) {
      report(source, performance.now() - began);
      return;
    }
    await new Promise((resolve) => {
      window.setTimeout(resolve, 0);
    });
  }
}

/**
 * The ring's cost per column: what the workers spent generating and meshing,
 * what the uploads cost, and what is left over as waiting.
 */
function report(source: RingSource, elapsed: number): void {
  if (typeof window === 'undefined' || !window.location.search.includes('debug=1')) return;
  const profile = source.profile?.();
  if (!profile) return;
  const columns = Math.max(1, profile.columns);
  // Worker time is measured inside the worker; whatever is left of the ring's
  // wall time is the time a column spent waiting for a free worker.
  const generate = profile.generateMs / columns;
  const mesh = profile.meshMs / columns;
  const upload = profile.uploadMs / columns;
  const wait = Math.max(0, (elapsed - profile.generateMs - profile.meshMs - profile.uploadMs) / columns);
  const busy = Math.min(1, (profile.generateMs + profile.meshMs) / Math.max(1, profile.workers * elapsed));
  console.log(
    `[boot] ring per column | generate ${generate.toFixed(0)} ms | mesh ${mesh.toFixed(0)} ms | ` +
      `upload ${upload.toFixed(1)} ms | wait ${wait.toFixed(0)} ms | columns ${columns} | ` +
      `queue ${profile.queue} | workers ${profile.workers} | busy ${(busy * 100).toFixed(0)}% | ` +
      `total ${elapsed.toFixed(0)} ms`,
  );
}
