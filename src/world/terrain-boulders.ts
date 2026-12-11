/**
 * Boulders and outcrops: small stone clusters on the meadow and the hillside,
 * half buried in the ground so they read as rock, not as dropped cubes.
 *
 * One cell every nine blocks rather than one every column: a field of them would
 * read as gravel, and a boulder needs empty ground around it to stand out.
 */

import { CHUNK_HEIGHT, CHUNK_SIZE, type ChunkData } from '../contracts';
import { BlockIds, SEA_LEVEL } from './blocks';
import { getLocalBlock, setLocalBlock } from './chunk';
import { sampleTerrain } from './terrain-height';
import { hash2 } from './terrain-noise';
import { siteCoversPoint, type StructureTerrainQuery } from './structures';

const CELL = 9;
/** Rocks stay clear of the spawn ring and the village ground around it. */
const CLEAR_RADIUS = 40;

/** Grey below, warm in the middle band, pale rock on the high ground. */
export function rockBlock(height: number, seed: number, x: number, z: number): number {
  if (height > 52) return BlockIds.snow;
  if (height > 38) return hash2(x, z, seed + 221) > 0.35 ? BlockIds.sandstone : BlockIds.gravel;
  return hash2(x, z, seed + 222) > 0.25 ? BlockIds.stone : BlockIds.basalt;
}

/**
 * Grows one rock: a squashed dome of stone, two to four blocks tall and wider at
 * the base, sunk a block into the ground so no face hangs in the air.
 */
function writeBoulder(chunk: ChunkData, worldX: number, worldZ: number, surface: number, size: number, seed: number): void {
  const minX = chunk.cx * CHUNK_SIZE;
  const minZ = chunk.cz * CHUNK_SIZE;
  const radius = size <= 2 ? 1 : 2;
  for (let dz = -radius; dz <= radius; dz += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const x = worldX + dx;
      const z = worldZ + dz;
      if (Math.abs(dx) + Math.abs(dz) > radius + 1) continue;
      const localX = x - minX;
      const localZ = z - minZ;
      if (localX < 0 || localX >= CHUNK_SIZE || localZ < 0 || localZ >= CHUNK_SIZE) continue;
      const taper = Math.abs(dx) + Math.abs(dz) > radius ? size - 1 : size;
      const pile = Math.max(1, taper - (hash2(x, z, seed + 231) > 0.6 ? 1 : 0));
      for (let dy = 0; dy < pile; dy += 1) {
        const y = surface + dy - 1;
        if (y < 1 || y >= CHUNK_HEIGHT) continue;
        // Never cut a tree or a structure: rock only fills open air.
        if (dy > 0 && getLocalBlock(chunk, localX, y, localZ) !== BlockIds.air) continue;
        if (dy === pile - 1) setLocalBlock(chunk, localX, y, localZ, rockBlock(surface + dy, seed, x, z));
        else setLocalBlock(chunk, localX, y, localZ, BlockIds.stone);
      }
    }
  }
}

export function addBoulders(chunk: ChunkData, seed: number): void {
  const minX = chunk.cx * CHUNK_SIZE;
  const minZ = chunk.cz * CHUNK_SIZE;
  const startCellX = Math.floor((minX - 4) / CELL);
  const endCellX = Math.floor((minX + CHUNK_SIZE + 4) / CELL);
  const startCellZ = Math.floor((minZ - 4) / CELL);
  const endCellZ = Math.floor((minZ + CHUNK_SIZE + 4) / CELL);
  const query: StructureTerrainQuery = { sample: (x, z) => sampleTerrain(seed, x, z) };

  for (let cellZ = startCellZ; cellZ <= endCellZ; cellZ += 1) {
    for (let cellX = startCellX; cellX <= endCellX; cellX += 1) {
      // Sparse: about one cell in seven carries a rock, and the meadow carries
      // fewer than the hillside.
      const roll = hash2(cellX, cellZ, seed + 241);
      const x = cellX * CELL + Math.floor(hash2(cellX, cellZ, seed + 251) * CELL);
      const z = cellZ * CELL + Math.floor(hash2(cellX, cellZ, seed + 261) * CELL);
      if (Math.hypot(x, z) < CLEAR_RADIUS) continue;
      // Rock never lands on a built place: a boulder inside a room would cut
      // through the walls and the floor.
      if (siteCoversPoint(seed, query, x, z, 3)) continue;
      const sample = sampleTerrain(seed, x, z);
      if (sample.height <= SEA_LEVEL + 1) continue;
      if (sample.biome !== 'meadow' && sample.biome !== 'forest' && sample.biome !== 'mountain') continue;
      const chance = sample.biome === 'mountain' ? 0.22 : 0.14;
      if (roll > chance) continue;
      const size = 2 + Math.floor(hash2(cellX, cellZ, seed + 271) * 3);
      writeBoulder(chunk, x, z, sample.height, size, seed);
    }
  }
}
