/**
 * Village layout: three fenced house plots around a plaza, a gravel path from
 * each gate to the plaza rim, a farm plot and the site dispatch that picks a
 * builder per structure type.
 */

import { BlockIds } from './blocks';
import { getBlockOrAir, lantern, plant, preparePlot, put } from './structures-build';
import { PLOT_PAD, buildHouse, frontEdge, houseExtents } from './structures-house';
import { SOLO_HOUSE, VILLAGE_HOUSES } from './structures-plans';
import { buildPlazaLife } from './structures-plaza';
import {
  buildBridge,
  buildSeasideRuin,
  buildShrine,
  buildTerraceRuin,
  buildWatchtower,
} from './structures-landmarks';
import type { StructureSite, StructureTerrainQuery } from './structures-data';
import type { ChunkData } from '../contracts';

export { VILLAGE_HOUSES };

const PLAZA_RADIUS = 5;

/**
 * A gravel lane from the gate to the nearest point of the plaza rim. It leaves
 * the gate straight out, so it never crosses a fence, then follows the ground
 * and skips the plaza itself and every plot in keepOut.
 */
function path(
  chunk: ChunkData,
  site: StructureSite,
  doorX: number,
  gateZ: number,
  facing: 1 | -1,
  query: StructureTerrainQuery,
  keepOut: { minX: number; maxX: number; minZ: number; maxZ: number },
): void {
  const leadZ = gateZ + facing * 3;
  const cells: { x: number; z: number }[] = [];
  for (let step = 1; step <= 3; step += 1) cells.push({ x: doorX, z: gateZ + facing * step });
  const offX = doorX - site.x;
  const offZ = leadZ - site.z;
  const length = Math.hypot(offX, offZ) || 1;
  const rimX = site.x + (offX / length) * PLAZA_RADIUS;
  const rimZ = site.z + (offZ / length) * PLAZA_RADIUS;
  const steps = Math.max(Math.abs(Math.round(rimX) - doorX), Math.abs(Math.round(rimZ) - leadZ));
  for (let step = 1; step <= steps; step += 1) {
    const t = step / steps;
    cells.push({ x: Math.round(doorX + (rimX - doorX) * t), z: Math.round(leadZ + (rimZ - leadZ) * t) });
  }
  for (const cell of cells) {
    if (cell.x >= keepOut.minX && cell.x <= keepOut.maxX && cell.z >= keepOut.minZ && cell.z <= keepOut.maxZ) continue;
    if (Math.hypot(cell.x - site.x, cell.z - site.z) <= PLAZA_RADIUS) continue;
    const ground = query.sample(cell.x, cell.z).height;
    put(chunk, cell.x, ground, cell.z, BlockIds.gravel);
    for (let y = ground + 1; y <= ground + 4; y += 1) put(chunk, cell.x, y, cell.z, BlockIds.air);
  }
}

/** Levels the plot under a plan and returns its floor height. */
function levelPlot(
  chunk: ChunkData,
  x: number,
  z: number,
  plan: typeof SOLO_HOUSE,
  query: StructureTerrainQuery,
  minBase = 0,
): number {
  const ext = houseExtents(plan);
  return preparePlot(
    chunk,
    x + ext.minX - PLOT_PAD,
    x + ext.maxX + PLOT_PAD,
    z + ext.minZ - PLOT_PAD,
    z + ext.maxZ + PLOT_PAD,
    query,
    minBase,
  );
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
  put(chunk, site.x, plazaY, site.z, BlockIds.glowshard);

  // The campfire, the well and its lantern sit inside the plaza floor.
  buildPlazaLife(chunk, site.x, plazaY, site.z);

  for (const plan of VILLAGE_HOUSES) {
    const houseX = site.x + plan.dx;
    const houseZ = site.z + plan.dz;
    const ext = houseExtents(plan);
    // A house never sits below the plaza, so its door opens onto the path.
    const houseBase = levelPlot(chunk, houseX, houseZ, plan, query, plazaY);
    buildHouse(chunk, houseX, houseBase, houseZ, plan);
    // The path starts at the gate, one block out from the fence line, and
    // keeps off the plot it belongs to.
    const gateZ = houseZ + frontEdge(plan) + plan.facing * PLOT_PAD;
    path(chunk, site, houseX, gateZ, plan.facing, query, {
      minX: houseX + ext.minX - PLOT_PAD,
      maxX: houseX + ext.maxX + PLOT_PAD,
      minZ: houseZ + ext.minZ - PLOT_PAD,
      maxZ: houseZ + ext.maxZ + PLOT_PAD,
    });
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
      const houseBase = levelPlot(chunk, site.x, site.z, SOLO_HOUSE, query);
      buildHouse(chunk, site.x, houseBase, site.z, SOLO_HOUSE);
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
