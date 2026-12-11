/**
 * Shapes shared by the mesher modules: one sampled cell, one merge cell, and the
 * packed numbers the merge test compares.
 */

import type { BlockId } from '../contracts';

/** One cell as the mesher reads it: block, sky light and block light. */
export interface Sample {
  id: BlockId;
  sky: number;
  block: number;
}

/** One candidate face waiting to be merged. */
export interface MaskCell {
  readonly layer: number;
  readonly ao: readonly number[];
  readonly sky: readonly number[];
  readonly block: readonly number[];
  readonly faceLight: number;
  readonly tile: number;
  readonly nameId: number;
  readonly tint: number;
  readonly maskType: number;
  readonly biome: number;
  readonly aoKey: number;
  readonly skyKey: number;
  readonly blockKey: number;
  readonly sway: number;
  readonly roughness: number;
  readonly specular: number;
}

/** Four ao values, 20 steps each, packed into one number. */
export function aoBits(values: readonly number[]): number {
  return (
    Math.round((values[0] ?? 1) * 20) +
    Math.round((values[1] ?? 1) * 20) * 32 +
    Math.round((values[2] ?? 1) * 20) * 1024 +
    Math.round((values[3] ?? 1) * 20) * 32768
  );
}

/** Four light values, 15 steps each, packed into one number. */
export function lightBits(values: readonly number[]): number {
  return (
    Math.round((values[0] ?? 0) * 15) +
    Math.round((values[1] ?? 0) * 15) * 16 +
    Math.round((values[2] ?? 0) * 15) * 256 +
    Math.round((values[3] ?? 0) * 15) * 4096
  );
}

/**
 * The merge test: same block, tile family, mask, biome, face light and the same
 * four corners. Numbers, not a string, so a full chunk builds no key strings.
 */
export function sameCell(a: MaskCell, b: MaskCell): boolean {
  return (
    a.nameId === b.nameId &&
    a.tint === b.tint &&
    a.maskType === b.maskType &&
    a.biome === b.biome &&
    a.faceLight === b.faceLight &&
    a.aoKey === b.aoKey &&
    a.skyKey === b.skyKey &&
    a.blockKey === b.blockKey
  );
}
