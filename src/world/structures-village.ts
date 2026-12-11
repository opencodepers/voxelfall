/**
 * Village layout: three houses around a plaza, a gravel path to each door, a
 * farm plot and the site dispatch that picks a builder per structure type.
 */

import { BlockIds } from './blocks';
import { getBlockOrAir, HOUSE_HALF, buildHouse, lantern, preparePlot, plant, put } from './structures-build';
import {
  buildBridge,
  buildSeasideRuin,
  buildShrine,
  buildTerraceRuin,
  buildWatchtower,
} from './structures-landmarks';
import type { StructureSite, StructureTerrainQuery } from './structures-data';
import type { ChunkData } from '../contracts';

interface HousePlan {
  readonly dx: number;
  readonly dz: number;
  /** +1 = the door faces +Z, -1 = it faces -Z. */
  readonly facing: 1 | -1;
}

/**
 * Three houses around a small plaza. Footprints are 7x7 and at least one block
 * apart, so no house can intersect another.
 */
export const VILLAGE_HOUSES: readonly HousePlan[] = [
  { dx: -7, dz: -6, facing: 1 },
  { dx: 6, dz: -5, facing: 1 },
  { dx: 0, dz: 7, facing: -1 },
];

const PLAZA_RADIUS = 5;

/**
 * A gravel path from the door apron to the nearest point of the plaza rim.
 * It follows the ground, skips the plaza itself and never enters a house.
 */
function path(chunk: ChunkData, site: StructureSite, doorX: number, doorZ: number, query: StructureTerrainQuery): void {
  const offX = doorX - site.x;
  const offZ = doorZ - site.z;
  const length = Math.hypot(offX, offZ) || 1;
  const rimX = site.x + (offX / length) * PLAZA_RADIUS;
  const rimZ = site.z + (offZ / length) * PLAZA_RADIUS;
  const steps = Math.max(Math.abs(Math.round(rimX) - doorX), Math.abs(Math.round(rimZ) - doorZ));
  for (let step = 0; step <= steps; step += 1) {
    const t = steps === 0 ? 0 : step / steps;
    const x = Math.round(doorX + (rimX - doorX) * t);
    const z = Math.round(doorZ + (rimZ - doorZ) * t);
    if (Math.hypot(x - site.x, z - site.z) <= PLAZA_RADIUS) continue;
    const ground = query.sample(x, z).height;
    put(chunk, x, ground, z, BlockIds.gravel);
    for (let y = ground + 1; y <= ground + 4; y += 1) put(chunk, x, y, z, BlockIds.air);
  }
}

function buildVillage(chunk: ChunkData, site: StructureSite, query: StructureTerrainQuery): void {
  // The plaza sits on the natural ground: no wide flat plateau, no long wall.
  const plazaY = query.sample(site.x, site.z).height;
  const radius = PLAZA_RADIUS;
  for (let dz = -radius; dz <= radius; dz += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (dx * dx + dz * dz > radius * radius + 2) continue;
      const x = site.x + dx;
      const z = site.z + dz;
      const terrain = Math.min(plazaY, query.sample(x, z).height);
      for (let y = plazaY + 1; y <= plazaY + 6; y += 1) put(chunk, x, y, z, BlockIds.air);
      for (let y = plazaY; y >= Math.max(1, terrain - 1); y -= 1) put(chunk, x, y, z, BlockIds.loam);
      const crossing = Math.abs(dx) <= 1 || Math.abs(dz) <= 1;
      put(chunk, x, plazaY, z, crossing ? BlockIds.gravel : BlockIds.meadow);
    }
  }

  // A single lit well stone in the middle, flush with the plaza floor so no
  // door path has to climb it.
  put(chunk, site.x, plazaY + 1, site.z, BlockIds.glowshard);

  for (const plan of VILLAGE_HOUSES) {
    const houseX = site.x + plan.dx;
    const houseZ = site.z + plan.dz;
    // A house never sits below the plaza, so its door opens onto the path.
    const houseBase = preparePlot(chunk, houseX, houseZ, query, plazaY);
    buildHouse(chunk, houseX, houseBase, houseZ, plan.facing);
    // A path from the door apron to the plaza rim, laid on the ground.
    const doorZ = houseZ + plan.facing * (HOUSE_HALF + 1);
    path(chunk, site, houseX, doorZ, query);
  }

  buildFarm(chunk, site, query);

  // Plaza lamps stand clear of every house wall and of the three door paths.
  for (const [dx, dz] of [
    [-4, -1],
    [-4, 1],
    [4, -1],
    [4, 1],
  ] as const) {
    const x = site.x + dx;
    const z = site.z + dz;
    if (getBlockOrAir(chunk, x, plazaY - 1, z) === BlockIds.air) continue;
    lantern(chunk, x, plazaY, z);
  }
  // Flowers keep off the door of the southern house, which sits on the plaza
  // edge and faces this strip.
  for (const [dx, dz] of [
    [-3, 0],
    [3, 0],
    [0, -3],
  ] as const) {
    plant(chunk, site.x + dx, plazaY + 1, site.z + dz);
  }
}

/**
 * A small farm plot south-west of the plaza: tilled soil rows with wheat and a
 * timber fence on the far side.
 */
function buildFarm(chunk: ChunkData, site: StructureSite, query: StructureTerrainQuery): void {
  const originX = site.x - 9;
  const originZ = site.z;
  for (let row = 0; row < 4; row += 1) {
    const z = originZ + row;
    for (let col = 0; col < 4; col += 1) {
      const x = originX + col;
      const ground = query.sample(x, z).height;
      put(chunk, x, ground, z, BlockIds.loam);
      put(chunk, x, ground + 1, z, BlockIds.air);
    }
  }
  for (const row of [1, 3]) {
    for (let col = 0; col < 4; col += 1) {
      const x = originX + col;
      const z = originZ + row;
      put(chunk, x, query.sample(x, z).height + 1, z, BlockIds.wheat);
    }
  }
  for (let col = 0; col < 4; col += 1) {
    const x = originX + col;
    const z = originZ + 4;
    put(chunk, x, query.sample(x, z).height + 1, z, BlockIds.timber);
  }
}

export function buildSite(chunk: ChunkData, site: StructureSite, query: StructureTerrainQuery): void {
  switch (site.type) {
    case 'blossom-house': {
      const houseBase = preparePlot(chunk, site.x, site.z, query);
      buildHouse(chunk, site.x, houseBase, site.z, 1);
      break;
    }
    case 'blossom-village':
      buildVillage(chunk, site, query);
      break;
    case 'watchtower':
      buildWatchtower(chunk, site, query);
      break;
    case 'shrine':
      buildShrine(chunk, site, query);
      break;
    case 'seaside-ruin':
      buildSeasideRuin(chunk, site, query);
      break;
    case 'terrace-ruin':
      buildTerraceRuin(chunk, site, query);
      break;
    case 'bridge':
      buildBridge(chunk, site, query);
      break;
  }
}
