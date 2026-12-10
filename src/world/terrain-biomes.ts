/**
 * Biome fields: temperature and moisture noise, and the classifier.
 */

import { SEA_LEVEL } from './blocks';
import { fbm2 } from './terrain-noise';
import type { Biome } from './terrain-types';

export function temperatureAt(seed: number, x: number, z: number): number {
  return fbm2(x * 0.0021, z * 0.0021, seed + 91, 3);
}

export function moistureAt(seed: number, x: number, z: number): number {
  return fbm2(x * 0.0024, z * 0.0024, seed + 101, 3);
}

export function classifyBiome(
  height: number,
  mountain: number,
  temperature: number,
  moisture: number,
): Biome {
  if (height <= SEA_LEVEL - 1) return 'ocean';
  if (height <= SEA_LEVEL + 2) return 'shore';
  if (height >= 52) return 'peak';
  if (height >= 42 || mountain > 0.7) return 'mountain';
  if (temperature < 0.33) return 'snow';
  if (temperature > 0.64 && moisture < 0.42) return 'desert';
  if (moisture > 0.52 && temperature > 0.36 && temperature < 0.64) return 'cherry';
  if (moisture > 0.5) return 'forest';
  return 'meadow';
}
