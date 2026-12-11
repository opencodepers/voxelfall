/**
 * VOXELFALL block catalogue. Ids 1-16 are the phase 1 ids and keep their
 * meaning. Phase 2 appends new blocks and adds optional light/shape fields.
 * All art is original.
 */

import type {
  BlockDefinition,
  BlockFaceTextures,
  BlockId,
  BlockRegistry,
  TextureKey,
} from '../contracts';
import { createBlockRegistry } from './block-registry';

export const BlockIds = {
  air: 0,
  loam: 1,
  meadow: 2,
  stone: 3,
  basalt: 4,
  dune: 5,
  snow: 6,
  gravel: 7,
  timber: 8,
  planks: 9,
  canopy: 10,
  glass: 11,
  glowshard: 12,
  brine: 13,
  mossrock: 14,
  emberore: 15,
  deeprock: 16,
  cherrylog: 17,
  cherryleaves: 18,
  snowgrass: 19,
  lava: 20,
  torch: 21,
  coal: 22,
  ferrite: 23,
  sandstone: 24,
  cactus: 25,
  wildflowers: 26,
  craftingTable: 27,
  chest: 28,
  bed: 29,
  wheat: 30,
} as const;

export const SEA_LEVEL = 26;

function allFaces(texture: TextureKey): BlockFaceTextures {
  return { east: texture, west: texture, north: texture, south: texture, up: texture, down: texture };
}

function cube(
  id: BlockId,
  name: string,
  displayName: string,
  textures: BlockFaceTextures,
  options: Partial<BlockDefinition> = {},
): BlockDefinition {
  return {
    id,
    name,
    displayName,
    textures,
    hardness: 1,
    tool: 'none',
    solid: true,
    transparent: false,
    emissive: 0,
    liquid: false,
    roughness: 0.9,
    specular: 0.03,
    sound: 'stone',
    ...options,
  };
}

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
  emissive: 1,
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

export const DEFAULT_BLOCKS: readonly BlockDefinition[] = [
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
  bed,
  wheat,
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
