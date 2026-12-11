/**
 * A village house: timber frame with light infill, a sandstone ceiling over
 * cool grey beams, bright window panes in dark frames, a stepped roof with a
 * timber eave and a one block overhang, a stone chimney and a fenced plot.
 *
 * Only cube and cross shapes exist in this engine, so the roof has no stair or
 * slab: the overhang, the eave and the ridge line have to carry the shape.
 */

import type { ChunkData } from '../contracts';
import { BlockIds } from './blocks';
import { clear, fill, plant, put } from './structures-build';
import { furnish } from './structures-room';
import type { HousePlan } from './structures-plans';

export const HOUSE_WALL_HEIGHT = 3;
/** Fenced yard ring, in blocks beyond the wall. */
export const PLOT_PAD = 2;

export interface Extents {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export function houseExtents(plan: HousePlan): Extents {
  const minX = -(plan.width >> 1);
  const maxX = minX + plan.width - 1;
  const minZ = -(plan.depth >> 1);
  const maxZ = minZ + plan.depth - 1;
  return { minX, maxX, minZ, maxZ };
}

/** The wall the door is in, relative to the house centre. */
export function frontEdge(plan: HousePlan): number {
  const ext = houseExtents(plan);
  return plan.facing > 0 ? ext.maxZ : ext.minZ;
}

/** The Z reach of each roof layer, from the overhanging eave to the ridge. */
export function roofReaches(plan: HousePlan): number[] {
  const ext = houseExtents(plan);
  const halfD = Math.max(-ext.minZ, ext.maxZ);
  const reaches: number[] = [];
  for (let reach = halfD + 1; reach > 0; reach -= 1) reaches.push(reach);
  reaches.push(0);
  return reaches;
}

/** Top of the roof ridge, the height a chimney must clear. */
export function ridgeHeight(plan: HousePlan, base: number): number {
  return base + HOUSE_WALL_HEIGHT + 2 + roofReaches(plan).length - 1;
}

export function buildHouse(chunk: ChunkData, x: number, base: number, z: number, plan: HousePlan): void {
  const ext = houseExtents(plan);
  const front = frontEdge(plan);
  const infill = plan.wall === 'plaster' ? BlockIds.sandstone : BlockIds.planks;

  // Floor: planks clear across the footprint.
  fill(chunk, x + ext.minX, x + ext.maxX, base, base, z + ext.minZ, z + ext.maxZ, BlockIds.planks);

  // Walls: dark posts on the corners and the wall centres, light infill
  // between them, and a dark beam along the top course. The posts and the beam
  // stand on the wall line, so the frame reads from inside the room too.
  for (let y = base + 1; y <= base + HOUSE_WALL_HEIGHT; y += 1) {
    for (let dz = ext.minZ; dz <= ext.maxZ; dz += 1) {
      for (let dx = ext.minX; dx <= ext.maxX; dx += 1) {
        const edgeX = dx === ext.minX || dx === ext.maxX;
        const edgeZ = dz === ext.minZ || dz === ext.maxZ;
        if (!edgeX && !edgeZ) continue;
        const post = (edgeX && edgeZ) || y === base + HOUSE_WALL_HEIGHT || dx === 0 || dz === 0;
        put(chunk, x + dx, y, z + dz, post ? BlockIds.timber : infill);
      }
    }
  }

  buildCeiling(chunk, x, base, z, ext);

  // Two panes in the front wall, each in a dark timber frame, with a sill.
  for (const wx of [-2, 2]) {
    put(chunk, x + wx, base + 1, z + front, BlockIds.timber);
    put(chunk, x + wx, base + 2, z + front, BlockIds.pane);
    for (const jx of [wx - 1, wx + 1]) put(chunk, x + jx, base + 2, z + front, BlockIds.timber);
  }

  // A window box of planks with flowers under the left window.
  put(chunk, x - 2, base + 1, z + front + plan.facing, BlockIds.planks);
  plant(chunk, x - 2, base + 2, z + front + plan.facing);

  // The two block doorway, cut after the wall so it is always open.
  clear(chunk, x, base + 1, z + front);
  clear(chunk, x, base + 2, z + front);

  buildRoof(chunk, x, base, z, plan, ext);
  buildChimney(chunk, x, base, z, plan);
  buildPlot(chunk, x, base, z, plan, ext);
  furnish(chunk, x, base, z, plan);
}

/**
 * A sandstone ceiling with its outer course and two beams in cool grey basalt,
 * plus a timber eave ring one block out. The eave carries the roof overhang.
 */
function buildCeiling(chunk: ChunkData, x: number, base: number, z: number, ext: Extents): void {
  const y = base + HOUSE_WALL_HEIGHT + 1;
  for (let dz = ext.minZ; dz <= ext.maxZ; dz += 1) {
    for (let dx = ext.minX; dx <= ext.maxX; dx += 1) {
      const outer = dx === ext.minX || dx === ext.maxX || dz === ext.minZ || dz === ext.maxZ;
      // The beams are cool grey basalt, so the ceiling has two colours: warm
      // sandstone and a cold line across it.
      const beam = dz === -2 || dz === 2;
      put(chunk, x + dx, y, z + dz, outer ? BlockIds.timber : beam ? BlockIds.basalt : BlockIds.sandstone);
    }
  }
  for (let dz = ext.minZ - 1; dz <= ext.maxZ + 1; dz += 1) {
    for (let dx = ext.minX - 1; dx <= ext.maxX + 1; dx += 1) {
      const ring = dx === ext.minX - 1 || dx === ext.maxX + 1 || dz === ext.minZ - 1 || dz === ext.maxZ + 1;
      if (ring) put(chunk, x + dx, y, z + dz, BlockIds.timber);
    }
  }
}

/**
 * A plank roof over a timber eave: the first layer hangs one block past the
 * wall on every side, each layer above steps one block in, and the ridge is a
 * dark timber cap. No stair or slab block exists, so the layers stay cubes.
 */
function buildRoof(chunk: ChunkData, x: number, base: number, z: number, plan: HousePlan, ext: Extents): void {
  const roofBase = base + HOUSE_WALL_HEIGHT + 2;
  roofReaches(plan).forEach((reach, layer) => {
    const y = roofBase + layer;
    for (let dx = ext.minX - 1; dx <= ext.maxX + 1; dx += 1) {
      for (let dz = -reach; dz <= reach; dz += 1) {
        const edge = reach === 0 || dz === -reach || dz === reach || dx === ext.minX - 1 || dx === ext.maxX + 1;
        put(chunk, x + dx, y, z + dz, edge ? BlockIds.timber : BlockIds.planks);
      }
    }
  });
}

/** A stone column from the ceiling through the roof, with a marked top. */
function buildChimney(chunk: ChunkData, x: number, base: number, z: number, plan: HousePlan): void {
  const top = ridgeHeight(plan, base) + 1;
  for (let y = base + HOUSE_WALL_HEIGHT + 1; y < top; y += 1) {
    put(chunk, x + plan.chimneyDx, y, z + plan.chimneyDz, BlockIds.stone);
  }
  put(chunk, x + plan.chimneyDx, top, z + plan.chimneyDz, BlockIds.chimney);
}

/** A low timber fence around the plot, with a gate, a bush and flowers. */
function buildPlot(chunk: ChunkData, x: number, base: number, z: number, plan: HousePlan, ext: Extents): void {
  const minX = ext.minX - PLOT_PAD;
  const maxX = ext.maxX + PLOT_PAD;
  const minZ = ext.minZ - PLOT_PAD;
  const maxZ = ext.maxZ + PLOT_PAD;
  const gateZ = z + frontEdge(plan) + plan.facing * PLOT_PAD;
  for (let dz = minZ; dz <= maxZ; dz += 1) {
    for (let dx = minX; dx <= maxX; dx += 1) {
      const edge = dx === minX || dx === maxX || dz === minZ || dz === maxZ;
      if (!edge) continue;
      const gate = z + dz === gateZ && Math.abs(dx) <= 1;
      if (gate) continue;
      put(chunk, x + dx, base + 1, z + dz, BlockIds.timber);
    }
  }
  // Two lit posts either side of the gate, so the door reads from the path.
  for (const dx of [-2, 2]) {
    put(chunk, x + dx, base + 1, gateZ, BlockIds.timber);
    put(chunk, x + dx, base + 2, gateZ, BlockIds.torch);
  }
  // A blossom bush against the wall and a pair of flowers in the yard.
  put(chunk, x + ext.maxX + 1, base + 1, z, BlockIds.cherryleaves);
  put(chunk, x + ext.maxX + 1, base + 2, z, BlockIds.cherryleaves);
  plant(chunk, x + ext.minX - 1, base + 1, z);
  plant(chunk, x + ext.minX - 1, base + 1, z + 1);
}
