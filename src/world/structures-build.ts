/**
 * Structure build helpers: the block writers every builder shares, plus the
 * village house itself.
 *
 * A house is a stone plinth, plank walls with framed windows, a two block
 * doorway and a four layer gable roof. Every roof block rests on the wall top
 * or on the roof layer under it, and there are no eaves to hang in the air.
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

export const HOUSE_HALF = 3;
export const HOUSE_WALL_HEIGHT = 3;
/** Dry apron around a house plot, so the plinth never ends in a sheer face. */
const PLOT_PAD = 1;

/**
 * Levels one plot to a single height: the tallest ground under it. Ground
 * below becomes a stone plinth, ground above is cut, and the air above the
 * plot is cleared. Returns the plot floor height.
 */
export function preparePlot(
  chunk: ChunkData,
  centreX: number,
  centreZ: number,
  query: StructureTerrainQuery,
  minBase = 0,
): number {
  const reach = HOUSE_HALF + PLOT_PAD;
  let base = minBase;
  for (let dz = -reach; dz <= reach; dz += 1) {
    for (let dx = -reach; dx <= reach; dx += 1) {
      base = Math.max(base, query.sample(centreX + dx, centreZ + dz).height);
    }
  }
  for (let dz = -reach; dz <= reach; dz += 1) {
    for (let dx = -reach; dx <= reach; dx += 1) {
      const x = centreX + dx;
      const z = centreZ + dz;
      const terrain = Math.min(base, query.sample(x, z).height);
      for (let y = base + 1; y <= base + 16; y += 1) clear(chunk, x, y, z);
      for (let y = base; y >= Math.max(1, terrain - 1); y -= 1) put(chunk, x, y, z, BlockIds.stone);
    }
  }
  return base;
}

export function buildHouse(chunk: ChunkData, x: number, base: number, z: number, facing: 1 | -1): void {
  const half = HOUSE_HALF;
  // Floor and walls.
  fill(chunk, x - half, x + half, base, base, z - half, z + half, BlockIds.planks);
  for (let y = base + 1; y <= base + HOUSE_WALL_HEIGHT; y += 1) {
    for (let dz = -half; dz <= half; dz += 1) {
      for (let dx = -half; dx <= half; dx += 1) {
        const edge = Math.abs(dx) === half || Math.abs(dz) === half;
        if (!edge) continue;
        const corner = Math.abs(dx) === half && Math.abs(dz) === half;
        const wall = corner ? BlockIds.cherrylog : y === base + HOUSE_WALL_HEIGHT ? BlockIds.timber : BlockIds.planks;
        put(chunk, x + dx, y, z + dz, wall);
      }
    }
  }

  // Door: a two-block opening in the middle of the facing wall.
  const doorZ = z + facing * half;
  clear(chunk, x, base + 1, doorZ);
  clear(chunk, x, base + 2, doorZ);

  // Windows sit in the wall plane, one block clear of the corners so a frame
  // of wall blocks always surrounds them.
  for (const side of [-1, 1]) {
    put(chunk, x + side * half, base + 2, z - 1, BlockIds.glass);
    put(chunk, x + side * half, base + 2, z + 1, BlockIds.glass);
    const backZ = z - facing * half;
    put(chunk, x + side * 2, base + 2, backZ, BlockIds.glass);
    put(chunk, x + side * half, base + 2, z, BlockIds.planks);
  }

  // Interior: one room with a bed, a chest and a lit torch. Everything stands
  // on the plank floor, and the first roof layer above is the ceiling.
  const back = z - facing * 2;
  put(chunk, x - 2, base + 1, back, BlockIds.bed);
  put(chunk, x + 2, base + 1, back, BlockIds.chest);
  put(chunk, x - 2, base + 1, z + facing * 2, BlockIds.torch);

  // Gable roof along X: each layer is narrower in Z and rests on the one below.
  const roofBase = base + HOUSE_WALL_HEIGHT + 1;
  for (let layer = 0; layer < 4; layer += 1) {
    const zExtent = half - layer;
    const y = roofBase + layer;
    fill(chunk, x - half, x + half, y, y, z - zExtent, z + zExtent, layer === 3 ? BlockIds.timber : BlockIds.planks);
  }

  // A lantern by the door and flowers on the apron, both standing on stone.
  lantern(chunk, x + half + 1, base, doorZ);
  plant(chunk, x - 2, base + 1, z + facing * (half + 1));
  plant(chunk, x + 2, base + 1, z + facing * (half + 1));
}
