/**
 * Block ids, sea level and the cube builder the catalogue modules share.
 *
 * Ids 1-16 are the phase 1 ids and keep their meaning. Later phases append new
 * ids, so a save written before a phase still loads with the same blocks.
 * All art is original.
 */

import type { BlockDefinition, BlockFaceTextures, BlockId, TextureKey } from '../contracts';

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
  pillow: 31,
  blanketRose: 32,
  blanketSage: 33,
  blanketAmber: 34,
  rug: 35,
  chain: 36,
  chimney: 37,
  pane: 38,
  lantern: 39,
} as const;

export const SEA_LEVEL = 26;

export function allFaces(texture: TextureKey): BlockFaceTextures {
  return { east: texture, west: texture, north: texture, south: texture, up: texture, down: texture };
}

export function cube(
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
