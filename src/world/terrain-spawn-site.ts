/**
 * Spawn site probes: nearby water, nearby ridge, and whether a tree would
 * stand on a spot.
 */

import { SEA_LEVEL } from './blocks';
import { heightAt, sampleTerrain } from './terrain-height';
import { hash2 } from './terrain-noise';
import { densityFor } from './terrain-vegetation';

export function nearbyWater(seed: number, x: number, z: number): boolean {
  for (let angle = 0; angle < 6; angle += 1) {
    const radians = (angle / 6) * Math.PI * 2;
    for (const distance of [22, 38]) {
      if (heightAt(seed, x + Math.cos(radians) * distance, z + Math.sin(radians) * distance) < SEA_LEVEL) {
        return true;
      }
    }
  }
  return false;
}

export function nearbyMountain(seed: number, x: number, z: number): number {
  let best = 0;
  for (let angle = 0; angle < 8; angle += 1) {
    const radians = (angle / 8) * Math.PI * 2;
    const height = heightAt(seed, x + Math.cos(radians) * 100, z + Math.sin(radians) * 100);
    if (height > best) best = height;
  }
  return best;
}

/** True when a generated tree trunk would stand within a few blocks of a spot. */
export function treeNear(seed: number, x: number, z: number, radius: number): boolean {
  const cellSize = 5;
  const startX = Math.floor((x - radius) / cellSize);
  const endX = Math.floor((x + radius) / cellSize);
  const startZ = Math.floor((z - radius) / cellSize);
  const endZ = Math.floor((z + radius) / cellSize);
  for (let cellX = startX; cellX <= endX; cellX += 1) {
    for (let cellZ = startZ; cellZ <= endZ; cellZ += 1) {
      const roll = hash2(cellX, cellZ, seed + 341);
      const originX = cellX * cellSize + Math.floor(hash2(cellX, cellZ, seed + 351) * cellSize);
      const originZ = cellZ * cellSize + Math.floor(hash2(cellX, cellZ, seed + 361) * cellSize);
      const sample = sampleTerrain(seed, originX, originZ);
      if (sample.height <= SEA_LEVEL + 1) continue;
      if (roll > densityFor(sample.biome)) continue;
      if (Math.abs(originX - x) <= radius && Math.abs(originZ - z) <= radius) return true;
    }
  }
  return false;
}
