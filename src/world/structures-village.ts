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
const VILLAGE_HOUSES: readonly HousePlan[] = [
  { dx: -7, dz: -6, facing: 1 },
  { dx: 6, dz: -5, facing: 1 },
  { dx: 0, dz: 7, facing: -1 },
];

/** A gravel path that follows the ground instead of cutting into it. */
function path(chunk: ChunkData, fromX: number, fromZ: number, toX: number, toZ: number, query: StructureTerrainQuery): void {
  const steps = Math.max(Math.abs(toX - fromX), Math.abs(toZ - fromZ));
  const alongX = Math.abs(toX - fromX) > Math.abs(toZ - fromZ);
  for (let step = 0; step <= steps; step += 1) {
    const t = steps === 0 ? 0 : step / steps;
    const x = Math.round(fromX + (toX - fromX) * t);
    const z = Math.round(fromZ + (toZ - fromZ) * t);
    for (let width = -1; width <= 1; width += 1) {
      const px = alongX ? x : x + width;
      const pz = alongX ? z + width : z;
      const ground = query.sample(px, pz).height;
      put(chunk, px, ground, pz, BlockIds.gravel);
      for (let y = ground + 1; y <= ground + 4; y += 1) put(chunk, px, y, pz, BlockIds.air);
    }
  }
}

function buildVillage(chunk: ChunkData, site: StructureSite, query: StructureTerrainQuery): void {
  // The plaza sits on the natural ground: no wide flat plateau, no long wall.
  const plazaY = query.sample(site.x, site.z).height;
  const radius = 5;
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

  // Well post in the middle of the plaza.
  for (let dz = -1; dz <= 1; dz += 1) {
    for (let dx = -1; dx <= 1; dx += 1) put(chunk, site.x + dx, plazaY + 1, site.z + dz, BlockIds.planks);
  }
  put(chunk, site.x, plazaY + 1, site.z, BlockIds.glowshard);

  for (const plan of VILLAGE_HOUSES) {
    const houseX = site.x + plan.dx;
    const houseZ = site.z + plan.dz;
    const houseBase = preparePlot(chunk, houseX, houseZ, query);
    buildHouse(chunk, houseX, houseBase, houseZ, plan.facing);
    // A path from the plaza to the door, laid on the ground it crosses.
    const doorZ = houseZ + plan.facing * (HOUSE_HALF + 1);
    const plazaEdgeZ = site.z + (plan.dz > 0 ? radius - 1 : -(radius - 1));
    path(chunk, site.x, plazaEdgeZ, houseX, doorZ, query);
  }

  for (const [dx, dz] of [
    [-4, -4],
    [4, -4],
    [-4, 4],
    [4, 4],
  ] as const) {
    const x = site.x + dx;
    const z = site.z + dz;
    if (getBlockOrAir(chunk, x, plazaY - 1, z) === BlockIds.air) continue;
    lantern(chunk, x, plazaY, z);
  }
  for (const [dx, dz] of [
    [-3, 0],
    [3, 0],
    [0, -3],
    [0, 3],
  ] as const) {
    plant(chunk, site.x + dx, plazaY + 1, site.z + dz);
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
