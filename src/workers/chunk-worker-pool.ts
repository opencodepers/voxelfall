import type {
  ChunkData,
  ChunkMesh,
  ChunkNeighbours,
  WorkerRequest,
  WorkerResponse,
} from '../contracts';

interface PendingRequest {
  resolve: (response: WorkerResponse) => void;
  reject: (error: Error) => void;
}

interface WorkerSlot {
  worker: Worker;
  pending: Map<number, PendingRequest>;
}

/**
 * Two workers on the smallest machine, so a ring always builds in parallel,
 * and at most six, so a big machine does not oversubscribe memory.
 */
function defaultWorkerCount(): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  return Math.max(2, Math.min(6, cores - 1));
}

/** Round-robin worker pool. Requests resolve on any worker; order is not kept. */
export class ChunkWorkerPool {
  private readonly slots: WorkerSlot[] = [];
  private nextRequestId = 1;
  private cursor = 0;
  private disposed = false;
  /** One world per pool, so the last generated seed is the world seed. */
  private seed = 0;

  constructor(workerCount = defaultWorkerCount()) {
    for (let index = 0; index < workerCount; index += 1) {
      const worker = new Worker(new URL('./chunk-worker.ts', import.meta.url), { type: 'module' });
      const slot: WorkerSlot = { worker, pending: new Map() };
      worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        this.handleMessage(slot, event.data);
      };
      worker.onerror = (event) => {
        const error = new Error(event.message || 'Chunk worker failed.');
        for (const pending of slot.pending.values()) pending.reject(error);
        slot.pending.clear();
      };
      this.slots.push(slot);
    }
  }

  get workerCount(): number {
    return this.slots.length;
  }

  async generate(
    seed: number,
    cx: number,
    cy: number,
    cz: number,
  ): Promise<{ chunk: ChunkData; ms: number }> {
    this.seed = seed;
    const response = await this.dispatch((requestId) => ({
      type: 'generate',
      requestId,
      payload: { seed, cx, cy, cz },
    }));
    if (response.type !== 'generated') {
      throw new Error('Worker did not return a chunk.');
    }
    return { chunk: response.payload.chunk, ms: response.payload.ms };
  }

  async mesh(
    chunk: ChunkData,
    neighbours?: ChunkNeighbours,
    relight = false,
  ): Promise<{ mesh: ChunkMesh; ms: number }> {
    const response = await this.dispatch((requestId) => ({
      type: 'mesh',
      requestId,
      // The seed rides along so the worker can tint grass and leaves by biome.
      payload: { chunk, neighbours, relight: relight || undefined, seed: this.seed },
    }) as WorkerRequest);
    if (response.type !== 'meshed') {
      throw new Error('Worker did not return a mesh.');
    }
    return { mesh: response.payload.mesh, ms: response.payload.ms };
  }

  async ping(): Promise<void> {
    const response = await this.dispatch((requestId) => ({ type: 'ping', requestId }));
    if (response.type !== 'pong') throw new Error('Worker did not answer.');
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const slot of this.slots) {
      for (const pending of slot.pending.values()) {
        pending.reject(new Error('Worker pool disposed.'));
      }
      slot.pending.clear();
      slot.worker.terminate();
    }
    this.slots.length = 0;
  }

  private dispatch(makeRequest: (requestId: number) => WorkerRequest): Promise<WorkerResponse> {
    if (this.disposed || this.slots.length === 0) {
      return Promise.reject(new Error('Worker pool is not available.'));
    }
    const slot = this.slots[this.cursor % this.slots.length];
    this.cursor += 1;
    if (!slot) return Promise.reject(new Error('Worker pool is not available.'));

    const requestId = this.nextRequestId;
    this.nextRequestId += 1;
    const request = makeRequest(requestId);

    return new Promise<WorkerResponse>((resolve, reject) => {
      slot.pending.set(requestId, { resolve, reject });
      slot.worker.postMessage(request);
    });
  }

  private handleMessage(slot: WorkerSlot, response: WorkerResponse): void {
    const pending = slot.pending.get(response.requestId);
    if (!pending) return;
    slot.pending.delete(response.requestId);
    if (response.type === 'error') {
      pending.reject(new Error(response.payload.message));
      return;
    }
    pending.resolve(response);
  }
}
