/**
 * Biome tint colours for the pack's greyscale masks.
 *
 * Pixel Perfection, like vanilla, ships grass tops and oak leaves as grey
 * masks: the game multiplies them by a biome colour when it draws them. These
 * are the colours VOXELFALL uses, one pair per biome, all from palette.ts.
 *
 * The mesher writes the biome index into the tile code and the terrain shader
 * reads it back, so both sides must agree on BIOME_ORDER.
 */

import type { Biome } from '../world/worldgen';
import type { PaletteKey } from './palette';

export interface BiomeTint {
  /** Colour for grass tops (shader mask kind 1). */
  readonly grass: PaletteKey;
  /** Colour for oak leaves (shader mask kind 2). */
  readonly foliage: PaletteKey;
}

/** Index order shared by the mesher and the shader. Do not reorder. */
export const BIOME_ORDER: readonly Biome[] = [
  'ocean',
  'shore',
  'meadow',
  'forest',
  'cherry',
  'desert',
  'snow',
  'mountain',
  'peak',
];

export const BIOME_TINT: Record<Biome, BiomeTint> = {
  ocean: { grass: 'grassDeep', foliage: 'leafDeep' },
  shore: { grass: 'grass', foliage: 'leaf' },
  meadow: { grass: 'grass', foliage: 'leaf' },
  forest: { grass: 'grassDeep', foliage: 'leafDeep' },
  cherry: { grass: 'grass', foliage: 'leaf' },
  desert: { grass: 'fern', foliage: 'leafLight' },
  snow: { grass: 'fern', foliage: 'leafLight' },
  mountain: { grass: 'grassDeep', foliage: 'leafDeep' },
  peak: { grass: 'grassDeep', foliage: 'leafDeep' },
};

/** Index of a biome in BIOME_ORDER. Unknown biomes fall back to meadow. */
export function biomeIndex(biome: Biome): number {
  const index = BIOME_ORDER.indexOf(biome);
  return index < 0 ? 2 : index;
}
