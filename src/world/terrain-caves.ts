/**
 * Cave and ravine carving fields.
 */

import { fbm2, value3 } from './terrain-noise';

export function isCave(seed: number, x: number, y: number, z: number): boolean {
  if (y < 3) return false;
  const n1 = value3(x * 0.043, y * 0.065, z * 0.043, seed + 201);
  const n2 = value3(x * 0.043, y * 0.065, z * 0.043, seed + 211);
  if (n1 > 0.7) return true;
  return Math.abs(n1 - 0.5) < 0.052 && Math.abs(n2 - 0.5) < 0.07;
}

export function isRavine(seed: number, x: number, z: number): boolean {
  const field = Math.abs(fbm2(x * 0.0032, z * 0.0032, seed + 301, 2) - 0.5);
  return field < 0.0035;
}
