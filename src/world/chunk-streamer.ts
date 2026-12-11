/**
 * Chunk streaming: the records, the worker jobs and the per-frame time slice.
 *
 * The load phase builds one ring list and keeps a fixed number of jobs in
 * flight, handing a freed worker its next column at once. The playing frame
 * still uses a time slice, so a move never hitches.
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
  ringCells,
  type ChunkRecord,
} from './chunk-stream';
import { enqueue, flushUploads, type UploadJob } from './chunk-upload';

export interface StreamStats {
  loaded: number;
  rendered: number;
  generating: number;
  meshing: number;
}

/** Milliseconds of chunk work a normal frame may spend. */
const FRAME_BUDGET_MS = 8;
/** Jobs in flight per worker during the load phase. */
const IN_FLIGHT_PER_WORKER = 3;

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
  // Per-ring totals: worker time, upload time and hand-out time.
  private busyGenerate = 0;
  private busyMesh = 0;
  private busyUpload = 0;
  private dispatchWait = 0;
  private columns = 0;
  // Are the browser's own frames being withheld during the ring?
  private frameMean = 0;
  private frameWorst = 0;
  // One ring per manager: the promise in flight, the stage it is on, and the
  // counters that show whether a second ring ever tried to start.
  private ringPromise: Promise<void> | null = null;
  private ringDone = 0;
  private ringStage = 'idle';
  private readyOnce = false;
  private ringsStarted = 0;
  private ringsFinished = 0;
  private ringsAbandoned = 0;
  /** Time the main thread withheld each load tick, summed over the ring. */
  private tickWait = 0;
  private tickResolve: (() => void) | null = null;
  /** A message-channel port, used as a tick that background tabs do not clamp. */
  private readonly tickPort: MessageChannel | null =
    typeof MessageChannel === 'undefined' ? null : new MessageChannel();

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
      void this.startGenerate(cell.cx, cell.cz);
    }
    for (const cell of meshCandidates(this.records, this.centerX, this.centerZ, radius, (r) =>
      readyWithNeighbours(this.records, r),
    )) {
      if (this.meshingCount >= this.maxMesh) break;
      void this.startMesh(cell.record);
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
      (ms) => {
        this.busyUpload += ms;
      },
    );
    this.overBudget = performance.now() - started > budgetMs;
  }

  readyCount(radius: number): number {
    return countReady(this.records, this.centerX, this.centerZ, radius);
  }

  ringTotal(radius: number): number {
    return countRing(radius);
  }

  /**
   * The load phase. One list, nearest first, drained through the pool with a
   * fixed number of jobs in flight; every column key is counted once.
   */
  async buildRing(
    worldX: number,
    worldZ: number,
    radius: number,
    onProgress: (progress: number, ready: number, total: number) => void,
  ): Promise<void> {
    this.centerX = Math.floor(worldX / CHUNK_SIZE);
    this.centerZ = Math.floor(worldZ / CHUNK_SIZE);
    const cells = ringCells(this.centerX, this.centerZ, radius);
    const total = cells.length;
    this.columns = total;
    this.busyGenerate = 0;
    this.busyMesh = 0;
    this.busyUpload = 0;
    this.dispatchWait = 0;
    this.tickWait = 0;
    this.frameMean = 0;
    this.frameWorst = 0;
    if (this.tickPort) {
      this.tickPort.port1.onmessage = () => {
        const resume = this.tickResolve;
        this.tickResolve = null;
        resume?.();
      };
    }
    // Sample the browser's frame interval for the whole ring, so a withheld
    // tick shows as a large gap instead of an unexplained wait.
    let sampled = 0;
    let sum = 0;
    let last = performance.now();
    let sampling = true;
    const sample = (): void => {
      const now = performance.now();
      const gap = now - last;
      last = now;
      sampled += 1;
      sum += gap;
      this.frameWorst = Math.max(this.frameWorst, gap);
      if (sampling) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    const limit = Math.max(3, this.pool.workerCount * IN_FLIGHT_PER_WORKER);
    let ready = 0;
    onProgress(0, 0, total);

    await this.drain(
      cells.map((cell) => () => this.startGenerate(cell.cx, cell.cz)),
      limit,
    );
    if (this.disposed) return;

    await this.drain(
      cells.map((cell) => () => {
        const record = this.records.get(keyOf(cell.cx, cell.cz));
        return record ? this.startMesh(record) : null;
      }),
      limit,
      () => {
        ready += 1;
        this.ringDone = ready;
        this.ringStage = 'meshing';
        onProgress(Math.min(1, ready / Math.max(1, total)), ready, total);
      },
    );
    if (this.disposed) return;

    // Uploads are main-thread work: batch them, and yield between batches so
    // the loading screen still paints. Nothing is held back here.
    let guard = 0;
    while (this.uploads.length > 0 && !this.disposed && guard < 1000) {
      guard += 1;
      flushUploads(
        this.renderer,
        this.uploads,
        this.records,
        this.centerX,
        this.centerZ,
        performance.now() + 8,
        8,
        (ms) => {
          this.busyUpload += ms;
        },
      );
      // A message-channel tick, not setTimeout: a background tab clamps timers
      // to about one per second, which is what stalled the ring on a reload.
      const askedAt = performance.now();
      await this.tick();
      this.tickWait += performance.now() - askedAt;
    }
    sampling = false;
    this.frameMean = sampled > 0 ? sum / sampled : 0;
  }

  /**
   * The load phase, single flight: a ready world answers at once, a ring in
   * flight hands back its own promise, and only an idle manager starts a ring.
   */
  ensureReady(
    worldX: number,
    worldZ: number,
    radius: number,
    onProgress: (progress: number, ready: number, total: number) => void,
  ): Promise<void> {
    if (this.readyOnce) return Promise.resolve();
    if (this.ringPromise) {
      this.ringsAbandoned += 1;
      console.log(
        `[boot] ring single-flight: a second request joined the running ring ` +
          `(stage ${this.ringStage}, ${this.ringDone} done, abandoned ${this.ringsAbandoned})`,
      );
      return this.ringPromise;
    }
    this.centerX = Math.floor(worldX / CHUNK_SIZE);
    this.centerZ = Math.floor(worldZ / CHUNK_SIZE);
    // Build the preset's ring, not a smaller one: the caller often asks for the
    // minimum it can play in, and a player must not see the rest fill in.
    const wanted = Math.max(radius, this.renderDistance);
    this.ringsStarted += 1;
    this.ringStage = 'building';
    this.ringDone = 0;
    const promise = fillRing(this, worldX, worldZ, wanted, onProgress)
      .then(() => {
        this.readyOnce = true;
        this.ringsFinished += 1;
      })
      .finally(() => {
        this.ringPromise = null;
        this.ringStage = 'idle';
      });
    this.ringPromise = promise;
    return promise;
  }

  /** What the loader's own ring is doing, for the boot guard to read. */
  ringState(): {
    stage: string;
    done: number;
    total: number;
    started: number;
    finished: number;
    abandoned: number;
    ready: boolean;
  } {
    return {
      stage: this.ringStage,
      done: this.ringDone,
      total: this.columns,
      started: this.ringsStarted,
      finished: this.ringsFinished,
      abandoned: this.ringsAbandoned,
      ready: this.readyOnce,
    };
  }

  /** This ring's totals, for the loading screen's report. */
  profile(): RingProfile {
    return {
      columns: this.columns,
      generateMs: this.busyGenerate,
      meshMs: this.busyMesh,
      uploadMs: this.busyUpload,
      dispatchWaitMs: this.dispatchWait,
      queue: this.uploads.length,
      workers: this.pool.workerCount,
      frameMeanMs: this.frameMean,
      frameWorstMs: this.frameWorst,
      ringsStarted: this.ringsStarted,
      ringsFinished: this.ringsFinished,
      ringsAbandoned: this.ringsAbandoned,
      tickWaitMs: this.tickWait,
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

  /** One main-thread task, on a message channel so background tabs do not clamp it. */
  private tick(): Promise<void> {
    const port = this.tickPort;
    if (!port) {
      return new Promise((resolve) => {
        window.setTimeout(resolve, 0);
      });
    }
    return new Promise((resolve) => {
      this.tickResolve = resolve;
      port.port2.postMessage(0);
    });
  }

  /**
   * Hand out jobs with a fixed in-flight limit. The next job is sent in the
   * same synchronous callback that frees a slot, so the pool never idles.
   */
  private async drain(
    jobs: Array<() => Promise<void> | null>,
    limit: number,
    onDone?: () => void,
  ): Promise<void> {
    let next = 0;
    let inFlight = 0;
    await new Promise<void>((resolve) => {
      const pump = (): void => {
        while (inFlight < limit && next < jobs.length) {
          const job = jobs[next];
          next += 1;
          const pending = job();
          if (!pending) continue;
          inFlight += 1;
          void pending.then(() => {
            inFlight -= 1;
            onDone?.();
            const freeAt = performance.now();
            pump();
            this.dispatchWait += performance.now() - freeAt;
            if (inFlight === 0 && next >= jobs.length) resolve();
          });
        }
        if (inFlight === 0 && next >= jobs.length) resolve();
      };
      pump();
    });
  }

  private startGenerate(cx: number, cz: number): Promise<void> | null {
    const key = keyOf(cx, cz);
    let record = this.records.get(key);
    if (!record) {
      record = createRecord(cx, cz);
      this.records.set(key, record);
    }
    if (record.generating || record.data) return null;
    record.generating = true;
    this.generatingCount += 1;
    return this.pool
      .generate(this.seed, cx, 0, cz)
      .then(({ chunk: data, ms }) => {
        record!.generating = false;
        this.generatingCount -= 1;
        if (this.disposed) return;
        record!.data = data;
        applyEditsInChunk(this.records, this.pendingEdits, cx, cz);
        // Worker time only: the wait for a free worker is not in here.
        this.busyGenerate += ms;
      })
      .catch((error) => {
        console.error('Chunk generation failed', error);
        record!.generating = false;
        this.generatingCount -= 1;
      });
  }

  private startMesh(record: ChunkRecord): Promise<void> | null {
    if (!record.data || record.meshing) return null;
    const data: ChunkData = record.data;
    record.meshing = true;
    record.forceRelight = false;
    this.meshingCount += 1;
    // Always relight from the 3x3 neighbourhood so borders agree.
    return this.pool
      .mesh(data, neighboursOf(this.records, record), true)
      .then(({ mesh, ms }) => {
        record!.meshing = false;
        this.meshingCount -= 1;
        if (this.disposed) return;
        this.busyMesh += ms;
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
