/**
 * VOXELFALL block catalogue.
 *
 * The definitions live in small modules beside this one; this file keeps the
 * public names every other module imports and the list the registry is built
 * from, so no import path outside it changes.
 */

import type { BlockDefinition, BlockId, BlockRegistry } from '../contracts';
import { BlockIds, SEA_LEVEL } from './blocks-core';
import { GROUND_BLOCKS } from './blocks-ground';
import { DETAIL_BLOCKS } from './blocks-detail';
import { VILLAGE_BLOCKS } from './blocks-village';
import { createBlockRegistry } from './block-registry';

export { BlockIds, SEA_LEVEL };

export const DEFAULT_BLOCKS: readonly BlockDefinition[] = [
  ...GROUND_BLOCKS,
  ...DETAIL_BLOCKS,
  ...VILLAGE_BLOCKS,
];

export const DEFAULT_HOTBAR: readonly BlockId[] = [
  BlockIds.meadow,
  BlockIds.stone,
  BlockIds.planks,
  BlockIds.timber,
  BlockIds.glass,
  BlockIds.torch,
  BlockIds.glowshard,
  BlockIds.cherryleaves,
  BlockIds.wildflowers,
];

/** Blocks a player may put in the hotbar or inventory. */
export const PLACEABLE_BLOCKS: readonly BlockId[] = DEFAULT_BLOCKS.filter(
  (definition) => !definition.liquid && definition.hardness >= 0,
).map((definition) => definition.id);

export function createDefaultRegistry(): BlockRegistry {
  return createBlockRegistry(DEFAULT_BLOCKS);
}
