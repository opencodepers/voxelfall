/**
 * Non-village structure builders: watchtower, shrine, seaside ruin, terrace
 * ruin and bridge. Each one prepares its own foundation, so no block hangs.
 */

import type { ChunkData } from '../contracts';
import { BlockIds } from './blocks';
import { hash2, type StructureSite, type StructureTerrainQuery } from './structures-data';
import { clear, fill, lantern, prepare, put, rotated } from './structures-build';

export function buildWatchtower(chunk: ChunkData, site: StructureSite, query: StructureTerrainQuery): void {
  prepare(chunk, site, query, BlockIds.stone);
  const base = site.base;
  fill(chunk, site.x - 3, site.x + 3, base, base, site.z - 3, site.z + 3, BlockIds.stone);
  for (let y = base + 1; y <= base + 10; y += 1) {
    for (let dz = -3; dz <= 3; dz += 1) {
      for (let dx = -3; dx <= 3; dx += 1) {
        const edge = Math.abs(dx) === 3 || Math.abs(dz) === 3;
        if (!edge) continue;
        const corner = Math.abs(dx) === 3 && Math.abs(dz) === 3;
        put(chunk, site.x + dx, y, site.z + dz, corner ? BlockIds.mossrock : BlockIds.stone);
      }
    }
  }
  // Door and slit windows.
  clear(chunk, site.x, base + 1, site.z + 3);
  clear(chunk, site.x, base + 2, site.z + 3);
  put(chunk, site.x + 3, base + 5, site.z, BlockIds.glass);
  put(chunk, site.x - 3, base + 5, site.z, BlockIds.glass);
  // Battlement and beacon. The merlons sit on the wall top, not one block
  // outside it, so no crenellation hangs over the drop.
  for (let dx = -3; dx <= 3; dx += 2) {
    put(chunk, site.x + dx, base + 11, site.z - 3, BlockIds.stone);
    put(chunk, site.x + dx, base + 11, site.z + 3, BlockIds.stone);
  }
  for (let dz = -3; dz <= 3; dz += 2) {
    put(chunk, site.x - 3, base + 11, site.z + dz, BlockIds.stone);
    put(chunk, site.x + 3, base + 11, site.z + dz, BlockIds.stone);
  }
  // Beacon stands on a corner merlon: the roof is hollow, so a beacon in the
  // middle would hang over nothing.
  put(chunk, site.x - 3, base + 12, site.z - 3, BlockIds.glowshard);
  put(chunk, site.x - 3, base + 13, site.z - 3, BlockIds.torch);
}

export function buildShrine(chunk: ChunkData, site: StructureSite, query: StructureTerrainQuery): void {
  prepare(chunk, site, query, BlockIds.stone);
  const base = site.base;
  fill(chunk, site.x - 4, site.x + 4, base, base, site.z - 4, site.z + 4, BlockIds.stone);
  for (const [dx, dz] of [
    [-3, -3],
    [3, -3],
    [-3, 3],
    [3, 3],
  ] as const) {
    for (let y = base + 1; y <= base + 4; y += 1) {
      put(chunk, site.x + dx, y, site.z + dz, BlockIds.mossrock);
    }
    put(chunk, site.x + dx, base + 5, site.z + dz, BlockIds.cherryleaves);
  }
  fill(chunk, site.x - 4, site.x + 4, base + 5, base + 5, site.z - 4, site.z + 4, BlockIds.planks);
  fill(chunk, site.x - 2, site.x + 2, base + 6, base + 6, site.z - 2, site.z + 2, BlockIds.cherryleaves);
  put(chunk, site.x, base + 1, site.z, BlockIds.glowshard);
  put(chunk, site.x, base + 2, site.z, BlockIds.torch);
  for (const [dx, dz] of [
    [-4, 0],
    [4, 0],
    [0, -4],
    [0, 4],
  ] as const) {
    put(chunk, site.x + dx, base + 1, site.z + dz, BlockIds.wildflowers, true);
  }
}

export function buildSeasideRuin(chunk: ChunkData, site: StructureSite, query: StructureTerrainQuery): void {
  prepare(chunk, site, query, BlockIds.sandstone);
  const base = site.base;
  fill(chunk, site.x - 4, site.x + 4, base, base, site.z - 3, site.z + 3, BlockIds.sandstone);
  // Broken walls and pillars, deliberately uneven.
  for (let dx = -4; dx <= 4; dx += 1) {
    const height = 1 + Math.floor(hash2(site.x + dx, site.z, 77) * 4);
    for (let y = base + 1; y <= base + height; y += 1) {
      put(chunk, site.x + dx, y, site.z - 3, y === base + 2 ? BlockIds.mossrock : BlockIds.stone);
    }
  }
  for (let dz = -3; dz <= 3; dz += 1) {
    if (hash2(site.x, site.z + dz, 78) > 0.55) continue;
    const height = 1 + Math.floor(hash2(site.x, site.z + dz, 79) * 3);
    for (let y = base + 1; y <= base + height; y += 1) {
      put(chunk, site.x - 4, y, site.z + dz, BlockIds.mossrock);
    }
  }
  for (const [dx, dz] of [
    [3, 2],
    [-2, 1],
    [1, -1],
  ] as const) {
    for (let y = base + 1; y <= base + 3; y += 1) put(chunk, site.x + dx, y, site.z + dz, BlockIds.stone);
    put(chunk, site.x + dx, base + 4, site.z + dz, BlockIds.mossrock);
  }
  put(chunk, site.x, base + 1, site.z, BlockIds.glowshard, true);
  put(chunk, site.x + 2, base + 1, site.z + 2, BlockIds.wildflowers, true);
}

export function buildTerraceRuin(chunk: ChunkData, site: StructureSite, query: StructureTerrainQuery): void {
  prepare(chunk, site, query, BlockIds.stone);
  const base = site.base;
  for (let tier = 0; tier < 3; tier += 1) {
    const y = base + tier * 2;
    const extent = 6 - tier;
    fill(chunk, site.x - extent, site.x + extent, y, y, site.z - extent, site.z + extent, tier === 0 ? BlockIds.meadow : BlockIds.loam);
    // Retaining wall on the downhill edge.
    for (let dx = -extent; dx <= extent; dx += 1) {
      put(chunk, site.x + dx, y + 1, site.z + extent, BlockIds.mossrock);
      put(chunk, site.x + dx, y + 2, site.z + extent, BlockIds.stone);
    }
    for (let dz = -extent; dz <= extent; dz += 1) {
      put(chunk, site.x + extent, y + 1, site.z + dz, BlockIds.mossrock);
    }
    for (let dx = -extent + 1; dx < extent; dx += 3) {
      put(chunk, site.x + dx, y + 1, site.z - extent + 1, BlockIds.wildflowers, true);
    }
  }
  // Broken arch on the top terrace.
  for (let y = base + 6; y <= base + 8; y += 1) {
    put(chunk, site.x - 2, y, site.z - 2, BlockIds.stone);
    put(chunk, site.x + 2, y, site.z - 2, BlockIds.stone);
  }
  put(chunk, site.x - 2, base + 9, site.z - 2, BlockIds.mossrock);
  put(chunk, site.x + 2, base + 9, site.z - 2, BlockIds.mossrock);
  put(chunk, site.x, base + 1, site.z, BlockIds.glowshard, true);
}

export function buildBridge(chunk: ChunkData, site: StructureSite, query: StructureTerrainQuery): void {
  const base = site.base;
  const length = 8;
  const width = 2;
  for (let along = -length; along <= length; along += 1) {
    for (let across = -width; across <= width; across += 1) {
      const point = rotated(site, along, across);
      put(chunk, point.x, base, point.z, BlockIds.planks);
      for (let y = base + 1; y <= base + 4; y += 1) clear(chunk, point.x, y, point.z);
      if (Math.abs(across) === width) {
        put(chunk, point.x, base + 1, point.z, BlockIds.timber);
        if (Math.abs(along) % 3 === 0) put(chunk, point.x, base + 2, point.z, BlockIds.torch);
      }
    }
  }
  // Pillars reach the river bed, so the deck never floats.
  for (const along of [-length + 1, 0, length - 1]) {
    for (const across of [-width, width]) {
      const point = rotated(site, along, across);
      const bed = Math.min(query.sample(point.x, point.z).height, base - 1);
      for (let y = base - 1; y >= Math.max(1, bed - 1); y -= 1) {
        put(chunk, point.x, y, point.z, BlockIds.stone);
      }
    }
  }
  for (const along of [-length, length]) {
    const point = rotated(site, along, 0);
    lantern(chunk, point.x, base, point.z);
  }
}
