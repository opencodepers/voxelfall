/**
 * Village blocks: the bed with its pillow and three blanket colours, the rug,
 * the hanging chain and the stone chimney.
 *
 * Only seven ids are added. Headboards, beams, tables and fence posts reuse
 * timber, plaster reuses sandstone, and the window glass reuses glass.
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

const pillow = cube(BlockIds.pillow, 'pillow', 'Pillow', allFaces('snow'), {
  hardness: 0.3,
  sound: 'soft',
  roughness: 1,
});

function blanket(id: number, name: string, displayName: string, top: Parameters<typeof allFaces>[0]) {
  return cube(
    id,
    name,
    displayName,
    { east: 'bark', west: 'bark', north: 'bark', south: 'bark', up: top, down: 'bark' },
    { hardness: 0.4, sound: 'soft', roughness: 1 },
  );
}

const blanketRose = blanket(BlockIds.blanketRose, 'blanket_rose', 'Rose blanket', 'cherry-leaves');
const blanketSage = blanket(BlockIds.blanketSage, 'blanket_sage', 'Sage blanket', 'leaves');
const blanketAmber = blanket(BlockIds.blanketAmber, 'blanket_amber', 'Amber blanket', 'sand');

const rug = cube(
  BlockIds.rug,
  'rug',
  'Rug',
  { east: 'bark', west: 'bark', north: 'bark', south: 'bark', up: 'cherry-leaves', down: 'bark' },
  { hardness: 0.4, sound: 'soft', roughness: 1 },
);

const chain = cube(BlockIds.chain, 'chain', 'Chain', allFaces('bark'), {
  hardness: 0.2,
  solid: false,
  transparent: true,
  shape: 'cross',
  sound: 'wood',
});

const chimney = cube(BlockIds.chimney, 'chimney', 'Chimney', allFaces('stone'), {
  hardness: 1.8,
  tool: 'pick',
  roughness: 0.8,
});

/**
 * A window pane: a light frosted tile, one block thick, so a window reads as a
 * pale pane from outside and inside and gives a soft glow at night instead of
 * showing a dark room through clear glass.
 */
const pane = cube(BlockIds.pane, 'pane', 'Window pane', allFaces('snow'), {
  hardness: 0.3,
  transparent: false,
  emissive: 0.12,
  light: 3,
  roughness: 0.35,
  specular: 0.5,
  sound: 'glass',
});

/**
 * A lantern: a warm glass cube on a dark frame, the reward of the stone trade
 * and the second half of the chest gift. It reuses the pane and bark tiles, so
 * the pack and the atlas wiring stay as they are.
 */
const lantern = cube(
  BlockIds.lantern,
  'lantern',
  'Lantern',
  { east: 'snow', west: 'snow', north: 'snow', south: 'snow', up: 'bark', down: 'bark' },
  { hardness: 0.3, emissive: 0.55, light: 7, roughness: 0.4, specular: 0.4, sound: 'glass' },
);

export const VILLAGE_BLOCKS: readonly BlockDefinition[] = [
  bed,
  wheat,
  pillow,
  blanketRose,
  blanketSage,
  blanketAmber,
  rug,
  chain,
  chimney,
  pane,
  lantern,
];
