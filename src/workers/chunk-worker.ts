/**
 * Chunk worker: generation, lighting and greedy meshing off the main thread.
 * Protocol lives in src/contracts.ts. The worker builds its own block registry
 * from the shared catalogue, so it needs no atlas pixels and no DOM.
 */

import type { WorkerRequest, WorkerResponse } from '../contracts';
import { createDefaultRegistry } from '../world/blocks';
import { computeChunkLight } from '../world/light';
import { meshChunk } from '../world/mesher';
import { generateChunk } from '../world/worldgen';

interface WorkerScope {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void;
}

const scope = self as unknown as WorkerScope;
const registry = createDefaultRegistry();

function reply(message: WorkerResponse, transfer: Transferable[] = []): void {
  scope.postMessage(message, transfer);
}

function chunkTransferList(chunk: { blocks: Uint16Array; heightmap: Uint8Array; skyLight?: Uint8Array; blockLight?: Uint8Array }): Transferable[] {
  const transfer: Transferable[] = [chunk.blocks.buffer as ArrayBuffer, chunk.heightmap.buffer as ArrayBuffer];
  if (chunk.skyLight) transfer.push(chunk.skyLight.buffer as ArrayBuffer);
  if (chunk.blockLight) transfer.push(chunk.blockLight.buffer as ArrayBuffer);
  return transfer;
}

scope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;

  try {
    switch (request.type) {
      case 'ping':
        reply({ type: 'pong', requestId: request.requestId });
        break;

      case 'generate': {
        const { seed, cx, cy, cz } = request.payload;
        const began = performance.now();
        const chunk = generateChunk(seed, cx, cy, cz);
        computeChunkLight(chunk, registry);
        const ms = performance.now() - began;
        reply({ type: 'generated', requestId: request.requestId, payload: { chunk, ms } }, chunkTransferList(chunk));
        break;
      }

      case 'mesh': {
        const chunk = request.payload.chunk;
        const neighbours = request.payload.neighbours ?? {};
        if (request.payload.relight) computeChunkLight(chunk, registry, neighbours);
        // The pool sends the world seed with every mesh so grass and leaves
        // can take their biome colour. Older requests fall back to no tint.
        const seed = (request.payload as { seed?: number }).seed ?? 0;
        const began = performance.now();
        const mesh = meshChunk(chunk, registry, neighbours, seed);
        const ms = performance.now() - began;
        const transfer: Transferable[] = [
          mesh.positions.buffer as ArrayBuffer,
          mesh.normals.buffer as ArrayBuffer,
          mesh.uvs.buffer as ArrayBuffer,
          mesh.ao.buffer as ArrayBuffer,
          mesh.light.buffer as ArrayBuffer,
          mesh.layers.buffer as ArrayBuffer,
          mesh.indices.buffer as ArrayBuffer,
        ];
        if (mesh.skyLight) transfer.push(mesh.skyLight.buffer as ArrayBuffer);
        if (mesh.blockLight) transfer.push(mesh.blockLight.buffer as ArrayBuffer);
        if (mesh.sway) transfer.push(mesh.sway.buffer as ArrayBuffer);
        if (mesh.roughness) transfer.push(mesh.roughness.buffer as ArrayBuffer);
        if (mesh.specular) transfer.push(mesh.specular.buffer as ArrayBuffer);
        if (mesh.water) {
          transfer.push(
            mesh.water.positions.buffer as ArrayBuffer,
            mesh.water.normals.buffer as ArrayBuffer,
            mesh.water.uvs.buffer as ArrayBuffer,
            mesh.water.skyLight.buffer as ArrayBuffer,
            mesh.water.blockLight.buffer as ArrayBuffer,
            mesh.water.depths.buffer as ArrayBuffer,
            mesh.water.indices.buffer as ArrayBuffer,
          );
        }
        reply({ type: 'meshed', requestId: request.requestId, payload: { mesh, ms } }, transfer);
        break;
      }

      default: {
        const unknown = request as { requestId?: number };
        reply({
          type: 'error',
          requestId: unknown.requestId ?? -1,
          payload: { message: 'Unknown worker request.' },
        });
      }
    }
  } catch (error) {
    reply({
      type: 'error',
      requestId: request.requestId,
      payload: { message: error instanceof Error ? error.message : String(error) },
    });
  }
};
