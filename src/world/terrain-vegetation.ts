/**
 * Vegetation: which tree grows where, how often, and the planting loop.
 */

import { CHUNK_SIZE, type ChunkData } from '../contracts';
import { SEA_LEVEL } from './blocks';
import { heightAt, sampleTerrain } from './terrain-height';
import { hash2 } from './terrain-noise';
import { writeTree, type TreeKind } from './terrain-trees';
import type { Biome } from './terrain-types';

export function treeKindFor(biome: Biome, seed: number, x: number, z: number): TreeKind | null {
  switch (biome) {
    case 'cherry':
      return 'cherry';
    case 'forest':
      return hash2(x, z, seed + 371) > 0.55 ? 'birch' : 'oak';
    case 'meadow':
      return hash2(x, z, seed + 372) > 0.72 ? 'birch' : 'oak';
    case 'snow':
    case 'mountain':
      return 'pine';
    case 'desert':
      return 'cactus';
    default:
      return null;
  }
}

export function densityFor(biome: Biome): number {
  switch (biome) {
    case 'cherry':
      return 0.38;
    case 'forest':
      return 0.34;
    case 'meadow':
      return 0.045;
    case 'snow':
      return 0.06;
    case 'mountain':
      return 0.03;
    case 'desert':
      return 0.05;
    default:
      return 0;
  }
}

export function addTrees(chunk: ChunkData, seed: number, blocked: (x: number, z: number) => boolean): void {
  const cellSize = 5;
  const margin = 5;
  const minX = chunk.cx * CHUNK_SIZE - margin;
  const maxX = chunk.cx * CHUNK_SIZE + CHUNK_SIZE + margin;
  const minZ = chunk.cz * CHUNK_SIZE - margin;
  const maxZ = chunk.cz * CHUNK_SIZE + CHUNK_SIZE + margin;
  const startCellX = Math.floor(minX / cellSize);
  const endCellX = Math.floor(maxX / cellSize);
  const startCellZ = Math.floor(minZ / cellSize);
  const endCellZ = Math.floor(maxZ / cellSize);

  for (let cellX = startCellX; cellX <= endCellX; cellX += 1) {
    for (let cellZ = startCellZ; cellZ <= endCellZ; cellZ += 1) {
      const roll = hash2(cellX, cellZ, seed + 341);
      const originX = cellX * cellSize + Math.floor(hash2(cellX, cellZ, seed + 351) * cellSize);
      const originZ = cellZ * cellSize + Math.floor(hash2(cellX, cellZ, seed + 361) * cellSize);
      const sample = sampleTerrain(seed, originX, originZ);
      if (sample.height <= SEA_LEVEL + 1) continue;
      if (sample.biome === 'ocean' || sample.biome === 'shore' || sample.biome === 'peak') continue;
      if (roll > densityFor(sample.biome)) continue;
      if (blocked(originX, originZ)) continue;

      const slope =
        Math.abs(heightAt(seed, originX + 2, originZ) - sample.height) +
        Math.abs(heightAt(seed, originX, originZ + 2) - sample.height);
      if (slope > 3) continue;

      const kind = treeKindFor(sample.biome, seed, originX, originZ);
      if (!kind) continue;
      writeTree(chunk, seed, originX, sample.height, originZ, kind);
    }
  }
}
