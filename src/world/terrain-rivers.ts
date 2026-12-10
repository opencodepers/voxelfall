/**
 * River field: two warped river courses, blended so the nearest one wins.
 */

import { smoothstep, value2 } from './terrain-noise';

export function riverStrength(seed: number, x: number, z: number): number {
  const warpX = x + (value2(x * 0.0032, z * 0.0032, seed + 61) - 0.5) * 110;
  const warpZ = z + (value2(x * 0.0032 + 41, z * 0.0032 - 19, seed + 62) - 0.5) * 110;
  const riverA = Math.abs(value2(warpX * 0.0021, warpZ * 0.0021, seed + 71) - 0.5) * 2;
  const riverB = Math.abs(value2(warpX * 0.0019 + 33, warpZ * 0.0019 - 27, seed + 81) - 0.5) * 2;
  const nearest = Math.min(riverA, riverB);
  return 1 - smoothstep(0.0, 0.14, nearest);
}
