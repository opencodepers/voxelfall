/**
 * Plaza life: the campfire, the well and the lantern post beside it. All three
 * sit inside the plaza floor the village builder lays first.
 */

import type { ChunkData } from '../contracts';
import { BlockIds } from './blocks';
import { lantern, put } from './structures-build';

/** Campfire centre, relative to the village centre. */
export const PLAZA_FIRE = { x: -3, z: 3 } as const;
/** Well centre, relative to the village centre. */
export const PLAZA_WELL = { x: 3, z: -3 } as const;
/** The message board post, relative to the village centre. */
export const PLAZA_BOARD = { x: 3, z: 3 } as const;

/** The eight stones around the fire. */
const RING: readonly (readonly [number, number])[] = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0], [1, 0],
  [-1, 1], [0, 1], [1, 1],
];

/** A stone ring, two logs and an ember block, with clear air above. */
export function buildCampfire(chunk: ChunkData, x: number, base: number, z: number): void {
  for (const [dx, dz] of RING) put(chunk, x + dx, base + 1, z + dz, BlockIds.stone);
  put(chunk, x, base + 1, z, BlockIds.timber);
  put(chunk, x + 1, base + 1, z, BlockIds.timber);
  put(chunk, x, base + 2, z, BlockIds.emberore);
  for (let y = base + 3; y <= base + 6; y += 1) put(chunk, x, y, z, BlockIds.air);
}

/**
 * A stone well: a ring, a dark stone shaft, two posts, a plank roof and a
 * timber bucket on a rope. The shaft is dry on purpose: a brine block above
 * sea level would read as buried water to the world checks.
 */
export function buildWell(chunk: ChunkData, x: number, base: number, z: number): void {
  for (let dz = -1; dz <= 1; dz += 1) {
    for (let dx = -1; dx <= 1; dx += 1) put(chunk, x + dx, base + 1, z + dz, BlockIds.stone);
  }
  put(chunk, x, base + 1, z, BlockIds.deeprock);
  put(chunk, x - 1, base + 2, z, BlockIds.timber);
  put(chunk, x + 1, base + 2, z, BlockIds.timber);
  put(chunk, x, base + 2, z, BlockIds.timber);
  for (let dz = -1; dz <= 1; dz += 1) {
    for (let dx = -1; dx <= 1; dx += 1) put(chunk, x + dx, base + 3, z + dz, BlockIds.planks);
  }
}

/**
 * A message board: a timber post with a two block wide plank panel at eye
 * height. The three lines are drawn on a plane in front of the panel.
 */
export function buildBoard(chunk: ChunkData, x: number, base: number, z: number): void {
  put(chunk, x, base + 1, z, BlockIds.timber);
  put(chunk, x, base + 2, z, BlockIds.timber);
  put(chunk, x, base + 3, z, BlockIds.planks);
  put(chunk, x + 1, base + 3, z, BlockIds.planks);
}

/** The campfire, the well, a lantern on a post beside the well and the board. */
export function buildPlazaLife(chunk: ChunkData, siteX: number, plazaY: number, siteZ: number): void {
  buildCampfire(chunk, siteX + PLAZA_FIRE.x, plazaY, siteZ + PLAZA_FIRE.z);
  buildWell(chunk, siteX + PLAZA_WELL.x, plazaY, siteZ + PLAZA_WELL.z);
  lantern(chunk, siteX + PLAZA_WELL.x + 2, plazaY, siteZ + PLAZA_WELL.z);
  buildBoard(chunk, siteX + PLAZA_BOARD.x, plazaY, siteZ + PLAZA_BOARD.z);
}
