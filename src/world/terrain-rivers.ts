/**
 * Water fields: two warped river courses and the broad lakes in flat ground.
 *
 * Both are fields in 0..1. The height field turns them into a channel that
 * meets the same sea level everywhere, so a river and a lake always join.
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

/**
 * Lake field: 1 in the middle of a lake, 0 on dry land, soft in between so the
 * shore is a slope of a few blocks rather than a wall.
 */
export function lakeStrength(seed: number, x: number, z: number): number {
  const field = value2(x * 0.0018, z * 0.0018, seed + 121);
  return 1 - smoothstep(0.22, 0.32, field);
}
