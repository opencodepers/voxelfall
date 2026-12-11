/**
 * Village blocks: the bed and the wheat crop. Moved from blocks.ts with no
 * change to either definition.
 */

import type { BlockDefinition } from '../contracts';
import { BlockIds, allFaces, cube } from './blocks-core';

const bed = cube(
  BlockIds.bed,
  'bed',
  'Bed',
  { east: 'bark', west: 'bark', north: 'bark', south: 'bark', up: 'snow', down: 'planks' },
  { hardness: 0.8, sound: 'soft', roughness: 0.95 },
);

const wheat = cube(BlockIds.wheat, 'wheat', 'Wheat', allFaces('leaves'), {
  hardness: 0.05,
  solid: false,
  transparent: true,
  shape: 'cross',
  tool: 'shears',
  sound: 'soft',
});

export const VILLAGE_BLOCKS: readonly BlockDefinition[] = [bed, wheat];
