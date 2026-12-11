/**
 * The load phase: fill and build the whole ring before the first playable
 * frame, in small slices, so a player never sees the world fill in.
 */

/** Per-stage column times for the slowest few columns, in milliseconds. */
export interface RingProfile {
  generate: number[];
  mesh: number[];
  upload: number[];
  queue: number;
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
  onProgress(0, 0, total);
  const enough = Math.ceil(total * ENOUGH);
  for (;;) {
    if (source.isDisposed()) return;
    source.update(worldX, worldZ, SLICE_MS, UPLOAD_CAP);
    const ready = source.readyCount(radius);
    onProgress(Math.min(1, ready / Math.max(1, total)), ready, total);
    if (ready >= enough) {
      report(source);
      return;
    }
    await new Promise((resolve) => {
      window.setTimeout(resolve, 0);
    });
  }
}

/** The slowest five columns per stage, so the next slow ring names its cost. */
function report(source: RingSource): void {
  if (typeof window === 'undefined' || !window.location.search.includes('debug=1')) return;
  const profile = source.profile?.();
  if (!profile) return;
  const list = (values: number[]): string => values.map((ms) => `${ms.toFixed(1)}`).join(', ');
  console.log(
    `[boot] ring slowest five | generate ${list(profile.generate)} | ` +
      `mesh ${list(profile.mesh)} | upload ${list(profile.upload)} | queue ${profile.queue}`,
  );
}
