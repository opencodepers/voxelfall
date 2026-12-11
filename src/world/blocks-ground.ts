/**
 * Ground and rock blocks: soil, turf, stone, sand, snow, timber, glass and the
 * deep rock. Moved from blocks.ts with no change to any definition.
 */

import type { BlockDefinition } from '../contracts';
import { BlockIds, allFaces, cube } from './blocks-core';

const loam = cube(BlockIds.loam, 'loam', 'Loam', allFaces('soil'), {
  hardness: 0.55,
  tool: 'shovel',
  sound: 'soft',
});

const meadow = cube(
  BlockIds.meadow,
  'meadow',
  'Meadow turf',
  {
    east: 'grass-side',
    west: 'grass-side',
    north: 'grass-side',
    south: 'grass-side',
    up: 'grass-top',
    down: 'soil',
  },
  { hardness: 0.7, tool: 'shovel', sound: 'soft' },
);

const stone = cube(BlockIds.stone, 'stone', 'Stone', allFaces('stone'), {
  hardness: 1.8,
  tool: 'pick',
  roughness: 0.8,
});

const basalt = cube(BlockIds.basalt, 'basalt', 'Basalt', allFaces('basalt'), {
  hardness: 2.2,
  tool: 'pick',
  roughness: 0.7,
});

const dune = cube(BlockIds.dune, 'dune', 'Dune sand', allFaces('sand'), {
  hardness: 0.5,
  tool: 'shovel',
  sound: 'sand',
  roughness: 0.98,
});

const snow = cube(BlockIds.snow, 'snow', 'Snow', allFaces('snow'), {
  hardness: 0.35,
  tool: 'shovel',
  sound: 'soft',
});

const gravel = cube(BlockIds.gravel, 'gravel', 'Gravel', allFaces('gravel'), {
  hardness: 0.7,
  tool: 'shovel',
  sound: 'sand',
});

const timber = cube(
  BlockIds.timber,
  'timber',
  'Timber',
  { east: 'bark', west: 'bark', north: 'bark', south: 'bark', up: 'planks', down: 'planks' },
  { hardness: 1.2, tool: 'axe', sound: 'wood' },
);

const planks = cube(BlockIds.planks, 'planks', 'Planks', allFaces('planks'), {
  hardness: 0.9,
  tool: 'axe',
  sound: 'wood',
});

const canopy = cube(BlockIds.canopy, 'canopy', 'Canopy', allFaces('leaves'), {
  hardness: 0.3,
  tool: 'shears',
  sound: 'soft',
  transparent: true,
});

const glass = cube(BlockIds.glass, 'glass', 'Glass', allFaces('glass'), {
  hardness: 0.3,
  transparent: true,
  roughness: 0.1,
  specular: 0.9,
  sound: 'glass',
});

const glowshard = cube(BlockIds.glowshard, 'glowshard', 'Glow shard', allFaces('crystal'), {
  hardness: 1.4,
  tool: 'pick',
  emissive: 0.9,
  light: 12,
  roughness: 0.4,
  sound: 'crystal',
});

const brine = cube(BlockIds.brine, 'brine', 'Brine', allFaces('water'), {
  hardness: -1,
  solid: false,
  transparent: true,
  liquid: true,
  roughness: 0.1,
  specular: 0.8,
  sound: 'water',
});

const mossrock = cube(BlockIds.mossrock, 'mossrock', 'Moss rock', allFaces('moss-stone'), {
  hardness: 2,
  tool: 'pick',
  roughness: 0.85,
});

const emberore = cube(BlockIds.emberore, 'emberore', 'Ember ore', allFaces('ember-ore'), {
  hardness: 3,
  tool: 'pick',
  emissive: 0.3,
  light: 4,
  roughness: 0.68,
});

const deeprock = cube(BlockIds.deeprock, 'deeprock', 'Deep rock', allFaces('bedrock'), {
  hardness: -1,
  tool: 'pick',
});

export const GROUND_BLOCKS: readonly BlockDefinition[] = [
  loam,
  meadow,
  stone,
  basalt,
  dune,
  snow,
  gravel,
  timber,
  planks,
  canopy,
  glass,
  glowshard,
  brine,
  mossrock,
  emberore,
  deeprock,
];
