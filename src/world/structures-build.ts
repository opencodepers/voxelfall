/**
 * Structure build helpers: the block writers, the lantern and the plot leveller
 * every builder shares. The village house itself lives in structures-house.
 */

import { CHUNK_HEIGHT, CHUNK_SIZE, type BlockId, type ChunkData } from '../contracts';
import { BlockIds } from './blocks';
import { getLocalBlock, setLocalBlock } from './chunk';
import { footprintHeight, type StructureSite, type StructureTerrainQuery } from './structures-data';

export function put(chunk: ChunkData, x: number, y: number, z: number, id: BlockId, onlyAir = false): void {
  const localX = x - chunk.cx * CHUNK_SIZE;
  const localZ = z - chunk.cz * CHUNK_SIZE;
  if (localX < 0 || localX >= CHUNK_SIZE || localZ < 0 || localZ >= CHUNK_SIZE) return;
  if (y < 1 || y >= CHUNK_HEIGHT) return;
  if (onlyAir && getLocalBlock(chunk, localX, y, localZ) !== BlockIds.air) return;
  setLocalBlock(chunk, localX, y, localZ, id);
}

export function clear(chunk: ChunkData, x: number, y: number, z: number): void {
  put(chunk, x, y, z, BlockIds.air);
}

export function fill(
  chunk: ChunkData,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  id: BlockId,
  onlyAir = false,
): void {
  for (let y = y0; y <= y1; y += 1) {
    for (let z = z0; z <= z1; z += 1) {
      for (let x = x0; x <= x1; x += 1) put(chunk, x, y, z, id, onlyAir);
    }
  }
}

export function getBlockOrAir(chunk: ChunkData, x: number, y: number, z: number): BlockId {
  const localX = x - chunk.cx * CHUNK_SIZE;
  const localZ = z - chunk.cz * CHUNK_SIZE;
  if (localX < 0 || localX >= CHUNK_SIZE || localZ < 0 || localZ >= CHUNK_SIZE) return BlockIds.air;
  if (y < 1 || y >= CHUNK_HEIGHT) return BlockIds.air;
  return getLocalBlock(chunk, localX, y, localZ);
}

export function rotated(site: StructureSite, dx: number, dz: number): { x: number; z: number } {
  return site.rotation === 0
    ? { x: site.x + dx, z: site.z + dz }
    : { x: site.x + dz, z: site.z + dx };
}

export function lantern(chunk: ChunkData, x: number, base: number, z: number): void {
  put(chunk, x, base + 1, z, BlockIds.timber);
  put(chunk, x, base + 2, z, BlockIds.timber);
  put(chunk, x, base + 3, z, BlockIds.torch);
}

/** Places a flower only on solid ground with clear air above it. */
export function plant(chunk: ChunkData, x: number, y: number, z: number): void {
  if (getBlockOrAir(chunk, x, y - 1, z) === BlockIds.air) return;
  put(chunk, x, y, z, BlockIds.wildflowers, true);
}

export function prepare(
  chunk: ChunkData,
  site: StructureSite,
  query: StructureTerrainQuery,
  foundation: BlockId,
): void {
  const height = footprintHeight(site.type);
  for (let dz = -site.radius; dz <= site.radius; dz += 1) {
    for (let dx = -site.radius; dx <= site.radius; dx += 1) {
      const x = site.x + dx;
      const z = site.z + dz;
      const terrain = query.sample(x, z).height;
      const floor = Math.min(terrain, site.base - 1);
      for (let y = site.base - 1; y >= Math.max(1, floor - 2); y -= 1) {
        put(chunk, x, y, z, foundation);
      }
      for (let y = site.base; y <= site.base + height; y += 1) clear(chunk, x, y, z);
    }
  }
}

/**
 * Levels one rectangular plot to a single height: the tallest ground under it.
 * Ground below becomes a stone plinth, ground above is cut, and the air above
 * the plot is cleared. Returns the plot floor height.
 */
export function preparePlot(
  chunk: ChunkData,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  query: StructureTerrainQuery,
  minBase = 0,
): number {
  let base = minBase;
  for (let z = minZ; z <= maxZ; z += 1) {
    for (let x = minX; x <= maxX; x += 1) base = Math.max(base, query.sample(x, z).height);
  }
  for (let z = minZ; z <= maxZ; z += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const terrain = Math.min(base, query.sample(x, z).height);
      for (let y = base + 1; y <= base + 18; y += 1) clear(chunk, x, y, z);
      for (let y = base; y >= Math.max(1, terrain - 1); y -= 1) put(chunk, x, y, z, BlockIds.stone);
    }
  }
  return base;
}
