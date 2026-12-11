/**
 * The load phase: build the whole ring before the first playable frame.
 *
 * The list of columns is made once and handed to the streamer, which keeps a
 * fixed number of jobs in flight and sends the next key the moment a worker
 * returns. The loader no longer limits how much is in flight.
 */

/** One ring's totals, in milliseconds, plus its column count and workers. */
export interface RingProfile {
  columns: number;
  generateMs: number;
  meshMs: number;
  uploadMs: number;
  dispatchWaitMs: number;
  queue: number;
  workers: number;
  frameMeanMs: number;
  frameWorstMs: number;
  ringsStarted: number;
  ringsFinished: number;
  ringsAbandoned: number;
  tickWaitMs: number;
}

/** What the loader needs from the chunk streamer. */
export interface RingSource {
  isDisposed(): boolean;
  buildRing(
    worldX: number,
    worldZ: number,
    radius: number,
    onProgress: (progress: number, ready: number, total: number) => void,
  ): Promise<void>;
  readyCount(radius: number): number;
  ringTotal(radius: number): number;
  profile(): RingProfile;
}

export async function fillRing(
  source: RingSource,
  worldX: number,
  worldZ: number,
  radius: number,
  onProgress: (progress: number, ready: number, total: number) => void,
): Promise<void> {
  const total = source.ringTotal(radius);
  onProgress(0, 0, total);
  const began = performance.now();
  await source.buildRing(worldX, worldZ, radius, onProgress);
  if (source.isDisposed()) return;
  report(source, performance.now() - began);
}

/**
 * The ring's cost per column: worker time, upload time, what is left over as
 * waiting, and the time it took to hand a freed worker its next column.
 */
function report(source: RingSource, elapsed: number): void {
  if (typeof window === 'undefined' || !window.location.search.includes('debug=1')) return;
  const profile = source.profile();
  // A ring with no columns is not a ring: say nothing about it.
  if (profile.columns <= 0) return;
  const columns = profile.columns;
  const generate = profile.generateMs / columns;
  const mesh = profile.meshMs / columns;
  const upload = profile.uploadMs / columns;
  const wait = Math.max(
    0,
    (elapsed - profile.generateMs - profile.meshMs - profile.uploadMs - profile.dispatchWaitMs) / columns,
  );
  const busy = Math.min(1, (profile.generateMs + profile.meshMs) / Math.max(1, profile.workers * elapsed));
  const visibility =
    typeof document === 'undefined' ? 'none' : `${document.visibilityState} hidden ${document.hidden}`;
  console.log(
    `[boot] ring per column | generate ${generate.toFixed(0)} ms | mesh ${mesh.toFixed(0)} ms | ` +
      `upload ${upload.toFixed(1)} ms | dispatch wait ${(profile.dispatchWaitMs / columns).toFixed(2)} ms | ` +
      `wait ${wait.toFixed(0)} ms | columns ${columns} | queue ${profile.queue} | workers ${profile.workers} | ` +
      `busy ${(busy * 100).toFixed(0)}% | total ${elapsed.toFixed(0)} ms`,
  );
  if (profile.ringsStarted > 1) {
    console.log(
      `[boot] RINGS: ${profile.ringsStarted} started, ${profile.ringsFinished} finished, ` +
        `${profile.ringsAbandoned} abandoned on this manager`,
    );
  }
  console.log(
    `[boot] ring ticks | ${visibility} | frame mean ${profile.frameMeanMs.toFixed(0)} ms | ` +
      `worst ${profile.frameWorstMs.toFixed(0)} ms | main thread away ${profile.tickWaitMs.toFixed(0)} ms`,
  );
}
