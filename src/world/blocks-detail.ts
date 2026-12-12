/**
 * Plants, ores and crafted blocks: cherry wood, snow turf, lava, torch, coal,
 * iron, sandstone, cactus, flowers and the crafting table and chest. Moved from
 * blocks.ts with no change to any definition.
 */

import type { BlockDefinition } from '../contracts';
import { BlockIds, allFaces, cube } from './blocks-core';

const cherrylog = cube(
  BlockIds.cherrylog,
  'cherrylog',
  'Cherry log',
  {
    east: 'cherry-bark',
    west: 'cherry-bark',
    north: 'cherry-bark',
    south: 'cherry-bark',
    up: 'planks',
    down: 'planks',
  },
  { hardness: 1.1, tool: 'axe', sound: 'wood' },
);

const cherryleaves = cube(BlockIds.cherryleaves, 'cherryleaves', 'Cherry blossom', allFaces('cherry-leaves'), {
  hardness: 0.25,
  tool: 'shears',
  sound: 'soft',
  transparent: true,
});

const snowgrass = cube(
  BlockIds.snowgrass,
  'snowgrass',
  'Snow turf',
  {
    east: 'snow-side',
    west: 'snow-side',
    north: 'snow-side',
    south: 'snow-side',
    up: 'snow',
    down: 'soil',
  },
  { hardness: 0.6, tool: 'shovel', sound: 'soft' },
);

const lava = cube(BlockIds.lava, 'lava', 'Lava', allFaces('lava'), {
  hardness: -1,
  solid: false,
  transparent: false,
  emissive: 1,
  light: 15,
  liquid: true,
  roughness: 0.4,
  sound: 'water',
});

const torch = cube(BlockIds.torch, 'torch', 'Torch', allFaces('torch'), {
  hardness: 0.05,
  solid: false,
  transparent: true,
  light: 14,
  // Half, not full: a full emissive term washed the sprite to a pale card.
  emissive: 0.5,
  shape: 'cross',
  sound: 'wood',
});

const coal = cube(BlockIds.coal, 'coal', 'Coal seam', allFaces('coal-ore'), {
  hardness: 2.2,
  tool: 'pick',
  roughness: 0.75,
});

const ferrite = cube(BlockIds.ferrite, 'ferrite', 'Iron vein', allFaces('iron-ore'), {
  hardness: 2.6,
  tool: 'pick',
  roughness: 0.72,
});

const sandstone = cube(BlockIds.sandstone, 'sandstone', 'Sandstone', allFaces('sandstone'), {
  hardness: 1.4,
  tool: 'pick',
  sound: 'stone',
});

const cactus = cube(
  BlockIds.cactus,
  'cactus',
  'Cactus',
  { east: 'cactus-side', west: 'cactus-side', north: 'cactus-side', south: 'cactus-side', up: 'cactus-top', down: 'cactus-top' },
  { hardness: 0.5, tool: 'axe', sound: 'soft', roughness: 0.95 },
);

const wildflowers = cube(BlockIds.wildflowers, 'wildflowers', 'Wildflowers', allFaces('wildflowers'), {
  hardness: 0.05,
  solid: false,
  transparent: true,
  shape: 'cross',
  tool: 'shears',
  sound: 'soft',
});

const craftingTable = cube(
  BlockIds.craftingTable,
  'crafting_table',
  'Crafting table',
  { east: 'bark', west: 'bark', north: 'bark', south: 'bark', up: 'planks', down: 'planks' },
  { hardness: 1.1, tool: 'axe', sound: 'wood' },
);

const chest = cube(
  BlockIds.chest,
  'chest',
  'Chest',
  { east: 'bark', west: 'bark', north: 'bark', south: 'bark', up: 'planks', down: 'planks' },
  { hardness: 1.2, tool: 'axe', sound: 'wood' },
);

export const DETAIL_BLOCKS: readonly BlockDefinition[] = [
  cherrylog,
  cherryleaves,
  snowgrass,
  lava,
  torch,
  coal,
  ferrite,
  sandstone,
  cactus,
  wildflowers,
  craftingTable,
  chest,
];
