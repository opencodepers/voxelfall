/**
 * Chunk mesh uploads: the queue and the per-frame time slice.
 *
 * Nearest columns upload first, and the slice stops when the deadline is spent,
 * so a slow upload never snowballs into a longer frame.
 */

import type { ChunkMesh, Renderer } from '../contracts';
import { keyOf, type ChunkRecord } from './chunk-stream';

export interface UploadJob {
  readonly record: ChunkRecord;
  readonly mesh: ChunkMesh;
}

export function enqueue(uploads: UploadJob[], record: ChunkRecord, mesh: ChunkMesh): void {
  uploads.push({ record, mesh });
}

/** Uploads until the deadline is spent or the cap is reached. */
export function flushUploads(
  renderer: Renderer,
  uploads: UploadJob[],
  records: ReadonlyMap<string, ChunkRecord>,
  centerX: number,
  centerZ: number,
  deadline: number,
  cap: number,
  onUpload?: (ms: number) => void,
): void {
  let uploaded = 0;
  while (uploads.length > 0 && uploaded < cap) {
    let best = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let i = 0; i < uploads.length; i += 1) {
      const job = uploads[i];
      const distance = Math.abs(job.record.cx - centerX) + Math.abs(job.record.cz - centerZ);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = i;
      }
    }
    const job = uploads.splice(best, 1)[0];
    const record = job.record;
    if (!record.data || !records.has(keyOf(record.cx, record.cz))) continue;
    if (record.handle) {
      renderer.removeChunk(record.handle);
      record.handle = null;
    }
    if (job.mesh.triangleCount > 0) {
      const started = performance.now();
      record.handle = renderer.uploadChunk(job.mesh);
      onUpload?.(performance.now() - started);
    }
    record.meshedRevision = record.data.revision;
    uploaded += 1;
    if (performance.now() > deadline) break;
  }
}
