/**
 * The per-cell reader the mesher uses, including the chunk borders.
 *
 * Samples are written into caller-provided objects: the mesher reads millions
 * of cells, so a fresh object per cell was the largest cost in a column.
 */

import { CHUNK_HEIGHT, CHUNK_SIZE, chunkIndex, type ChunkData, type ChunkNeighbours } from '../contracts';
import type { Sample } from './mesh-types';

/** Scratch samples, one per caller that needs it live at the same time. */
export const S_FRONT: Sample = { id: 0, sky: 15, block: 0 };
export const S_SIDE_A: Sample = { id: 0, sky: 15, block: 0 };
export const S_SIDE_B: Sample = { id: 0, sky: 15, block: 0 };
export const S_CORNER: Sample = { id: 0, sky: 15, block: 0 };
export const S_OTHER: Sample = { id: 0, sky: 15, block: 0 };

/** Read one cell, across a chunk border when the coordinates leave the chunk. */
export function sampleInto(
  out: Sample,
  chunk: ChunkData,
  neighbours: ChunkNeighbours,
  x: number,
  y: number,
  z: number,
): void {
  if (y >= CHUNK_HEIGHT) {
    out.id = 0;
    out.sky = 15;
    out.block = 0;
    return;
  }
  if (y < 0) {
    out.id = 0;
    out.sky = 0;
    out.block = 0;
    return;
  }

  const dx = x < 0 ? -1 : x >= CHUNK_SIZE ? 1 : 0;
  const dz = z < 0 ? -1 : z >= CHUNK_SIZE ? 1 : 0;
  let neighbour: ChunkData | undefined = chunk;
  if (dx === -1 && dz === -1) neighbour = neighbours.northWest;
  else if (dx === 1 && dz === -1) neighbour = neighbours.northEast;
  else if (dx === -1 && dz === 1) neighbour = neighbours.southWest;
  else if (dx === 1 && dz === 1) neighbour = neighbours.southEast;
  else if (dx === -1) neighbour = neighbours.west;
  else if (dx === 1) neighbour = neighbours.east;
  else if (dz === -1) neighbour = neighbours.north;
  else if (dz === 1) neighbour = neighbours.south;
  if (!neighbour) {
    out.id = 0;
    out.sky = 15;
    out.block = 0;
    return;
  }

  const localX = x - dx * CHUNK_SIZE;
  const localZ = z - dz * CHUNK_SIZE;
  const index = chunkIndex(localX, y, localZ);
  out.id = neighbour.blocks[index] ?? 0;
  out.sky = neighbour.skyLight?.[index] ?? 15;
  out.block = neighbour.blockLight?.[index] ?? 0;
}
