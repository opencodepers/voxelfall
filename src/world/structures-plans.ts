/**
 * House plans: the footprint, facing, wall infill and blanket colour of each
 * village house. The builder, the checker and the capture rig read this list,
 * so none of them can drift from the others.
 */

import { BlockIds } from './blocks';

export interface HousePlan {
  readonly dx: number;
  readonly dz: number;
  /** +1 = the door faces +Z, -1 = it faces -Z. */
  readonly facing: 1 | -1;
  /** Footprint in X, 7 or 8 blocks. */
  readonly width: 7 | 8;
  /** Footprint in Z, 7 or 8 blocks. */
  readonly depth: 7 | 8;
  /** Light infill between the timber posts. */
  readonly wall: 'planks' | 'plaster';
  /** Blanket colour over the foot of the bed. */
  readonly blanket: number;
  /** Stone chimney column, relative to the house centre. */
  readonly chimneyDx: number;
  readonly chimneyDz: number;
  /** Z blocks the roof steps in per layer. */
  readonly roofStep: 2 | 3;
}

/**
 * Three one-storey houses around the plaza. The footprints are wider than they
 * are tall, the roofs differ in depth, the walls use two infills and every bed
 * gets its own blanket colour.
 */
export const VILLAGE_HOUSES: readonly HousePlan[] = [
  { dx: -10, dz: -9, facing: 1, width: 7, depth: 7, wall: 'planks', blanket: BlockIds.blanketRose, chimneyDx: 2, chimneyDz: -2, roofStep: 2 },
  { dx: 10, dz: -9, facing: 1, width: 8, depth: 7, wall: 'plaster', blanket: BlockIds.blanketSage, chimneyDx: -2, chimneyDz: -2, roofStep: 2 },
  { dx: 0, dz: 10, facing: -1, width: 7, depth: 8, wall: 'planks', blanket: BlockIds.blanketAmber, chimneyDx: 2, chimneyDz: -2, roofStep: 2 },
];

/** The lone blossom house elsewhere in the world uses the same plan shape. */
export const SOLO_HOUSE: HousePlan = {
  dx: 0,
  dz: 0,
  facing: 1,
  width: 7,
  depth: 7,
  wall: 'plaster',
  blanket: BlockIds.blanketRose,
  chimneyDx: 2,
  chimneyDz: -2,
  roofStep: 2,
};
