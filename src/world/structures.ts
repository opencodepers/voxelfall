/**
 * Deterministic phase 4 structures.
 *
 * Sites live on a world-space grid and are rebuilt into every chunk they
 * intersect, so a village or bridge streams and meshes like normal terrain.
 * Builders only use existing block ids and never touch the DOM or Three.
 */

import { CHUNK_HEIGHT, CHUNK_SIZE, type BlockId, type ChunkData } from '../contracts';
import { BlockIds, SEA_LEVEL } from './blocks';
import { getLocalBlock, setLocalBlock } from './chunk';

export type StructureType =
  | 'blossom-house'
  | 'blossom-village'
  | 'watchtower'
  | 'shrine'
  | 'seaside-ruin'
  | 'terrace-ruin'
  | 'bridge';

export interface StructureTerrainSample {
  readonly height: number;
  readonly biome: string;
  readonly river: number;
  readonly mountain: number;
}

export interface StructureTerrainQuery {
  sample(x: number, z: number): StructureTerrainSample;
}

export interface StructureSite {
  readonly id: string;
  readonly type: StructureType;
  readonly x: number;
  readonly z: number;
  readonly base: number;
  readonly radius: number;
  /** 0 = long axis X, 1 = long axis Z. */
  readonly rotation: number;
}

const SITE_SPACING = 48;
const SPAWN_SITE_CACHE = new Map<number, StructureSite | null>();

function hash2(x: number, z: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function radiusFor(type: StructureType): number {
  switch (type) {
    case 'blossom-village':
      return 11;
    case 'watchtower':
      return 4;
    case 'shrine':
      return 5;
    case 'seaside-ruin':
      return 5;
    case 'terrace-ruin':
      return 6;
    case 'bridge':
      return 8;
    default:
      return 4;
  }
}

function footprintHeight(type: StructureType): number {
  switch (type) {
    case 'blossom-village':
      return 12;
    case 'watchtower':
      return 18;
    case 'shrine':
      return 10;
    case 'seaside-ruin':
      return 8;
    case 'terrace-ruin':
      return 10;
    case 'bridge':
      return 6;
    default:
      return 9;
  }
}

function sampleFootprint(
  query: StructureTerrainQuery,
  x: number,
  z: number,
  radius: number,
): { min: number; max: number; sum: number; water: boolean } {
  let min = CHUNK_HEIGHT;
  let max = 0;
  let sum = 0;
  let count = 0;
  let water = false;
  for (let dz = -radius; dz <= radius; dz += Math.max(1, Math.floor(radius / 2))) {
    for (let dx = -radius; dx <= radius; dx += Math.max(1, Math.floor(radius / 2))) {
      const sample = query.sample(x + dx, z + dz);
      min = Math.min(min, sample.height);
      max = Math.max(max, sample.height);
      sum += sample.height;
      count += 1;
      if (sample.height <= SEA_LEVEL) water = true;
    }
  }
  return { min, max, sum: sum / Math.max(1, count), water };
}

function makeSite(
  seed: number,
  type: StructureType,
  x: number,
  z: number,
  query: StructureTerrainQuery,
  id: string,
): StructureSite | null {
  const radius = radiusFor(type);
  const sample = query.sample(x, z);
  const footprint = sampleFootprint(query, x, z, radius);

  if (type === 'bridge') {
    if (sample.river < 0.18 || footprint.min > SEA_LEVEL + 1) return null;
    return {
      id,
      type,
      x,
      z,
      base: SEA_LEVEL + 2,
      radius,
      rotation: hash2(x, z, seed + 911) > 0.5 ? 1 : 0,
    };
  }

  if (footprint.min <= SEA_LEVEL + 1) return null;
  const maxSlope = type === 'terrace-ruin' ? 9 : 6;
  if (footprint.max - footprint.min > maxSlope) return null;
  if (type === 'watchtower' && sample.height < 38) return null;
  if (type === 'shrine' && sample.height < 34 && sample.mountain < 0.35) return null;

  return {
    id,
    type,
    x,
    z,
    base: footprint.max,
    radius,
    rotation: hash2(x, z, seed + 912) > 0.5 ? 1 : 0,
  };
}

function siteForCell(
  seed: number,
  cellX: number,
  cellZ: number,
  query: StructureTerrainQuery,
): StructureSite | null {
  const roll = hash2(cellX, cellZ, seed + 7001);
  if (roll > 0.62) return null;
  const x = cellX * SITE_SPACING + 10 + Math.floor(hash2(cellX, cellZ, seed + 7002) * 28);
  const z = cellZ * SITE_SPACING + 10 + Math.floor(hash2(cellX, cellZ, seed + 7003) * 28);
  const sample = query.sample(x, z);
  const slope =
    Math.abs(query.sample(x + 4, z).height - sample.height) +
    Math.abs(query.sample(x, z + 4).height - sample.height);

  let type: StructureType | null = null;
  if (sample.river > 0.24 && sample.height <= SEA_LEVEL + 2) type = 'bridge';
  else if (sample.height >= 42) type = hash2(cellX, cellZ, seed + 7004) > 0.45 ? 'watchtower' : 'shrine';
  else if (sample.biome === 'shore' || sample.biome === 'ocean') type = 'seaside-ruin';
  else if (slope > 3 || (sample.biome === 'mountain' && sample.height < 42 && hash2(cellX, cellZ, seed + 7006) > 0.5)) {
    type = 'terrace-ruin';
  }
  else if (sample.biome === 'cherry' || sample.biome === 'meadow' || sample.biome === 'forest') {
    type = hash2(cellX, cellZ, seed + 7005) > 0.62 ? 'blossom-village' : 'blossom-house';
  } else if (sample.biome === 'mountain' || sample.biome === 'snow') {
    type = 'shrine';
  }
  if (!type) return null;
  return makeSite(seed, type, x, z, query, `site:${cellX},${cellZ}`);
}

/**
 * A guaranteed village anchor near the origin. findSpawn uses it to place the
 * player near a built place, and writeStructures includes it in every world.
 */
export function spawnVillageSite(seed: number, query: StructureTerrainQuery): StructureSite | null {
  const cached = SPAWN_SITE_CACHE.get(seed);
  if (cached !== undefined) return cached;

  let best: StructureSite | null = null;
  let bestScore = -Infinity;
  for (let z = -128; z <= 128; z += 16) {
    for (let x = -128; x <= 128; x += 16) {
      const sample = query.sample(x, z);
      if (sample.height < SEA_LEVEL + 2 || sample.height > 48) continue;
      if (sample.biome === 'ocean' || sample.biome === 'shore' || sample.biome === 'peak') continue;
      const site = makeSite(seed, 'blossom-village', x, z, query, 'spawn-village');
      if (!site) continue;
      let score = 0;
      if (sample.biome === 'cherry') score += 80;
      else if (sample.biome === 'meadow') score += 35;
      else if (sample.biome === 'forest') score += 25;
      score -= Math.hypot(x, z) * 0.35;
      for (let angle = 0; angle < 8; angle += 1) {
        const radians = (angle / 8) * Math.PI * 2;
        const far = query.sample(x + Math.cos(radians) * 48, z + Math.sin(radians) * 48);
        if (far.height < SEA_LEVEL) score += 18;
        if (far.height > SEA_LEVEL + 20) score += 12;
      }
      if (score > bestScore) {
        bestScore = score;
        best = site;
      }
    }
  }
  SPAWN_SITE_CACHE.set(seed, best);
  return best;
}

export function findStructureSiteNear(
  seed: number,
  x: number,
  z: number,
  radius: number,
  query: StructureTerrainQuery,
): StructureSite | null {
  let best: StructureSite | null = null;
  let bestDistance = radius * radius;
  const spawn = spawnVillageSite(seed, query);
  if (spawn) {
    const distance = (spawn.x - x) ** 2 + (spawn.z - z) ** 2;
    if (distance <= bestDistance) {
      best = spawn;
      bestDistance = distance;
    }
  }
  const cellRadius = Math.ceil(radius / SITE_SPACING) + 1;
  const centerX = Math.round(x / SITE_SPACING);
  const centerZ = Math.round(z / SITE_SPACING);
  for (let dz = -cellRadius; dz <= cellRadius; dz += 1) {
    for (let dx = -cellRadius; dx <= cellRadius; dx += 1) {
      const site = siteForCell(seed, centerX + dx, centerZ + dz, query);
      if (!site) continue;
      const distance = (site.x - x) ** 2 + (site.z - z) ** 2;
      if (distance < bestDistance) {
        best = site;
        bestDistance = distance;
      }
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Chunk writer
// ---------------------------------------------------------------------------

function put(chunk: ChunkData, x: number, y: number, z: number, id: BlockId, onlyAir = false): void {
  const localX = x - chunk.cx * CHUNK_SIZE;
  const localZ = z - chunk.cz * CHUNK_SIZE;
  if (localX < 0 || localX >= CHUNK_SIZE || localZ < 0 || localZ >= CHUNK_SIZE) return;
  if (y < 1 || y >= CHUNK_HEIGHT) return;
  if (onlyAir && getLocalBlock(chunk, localX, y, localZ) !== BlockIds.air) return;
  setLocalBlock(chunk, localX, y, localZ, id);
}

function clear(chunk: ChunkData, x: number, y: number, z: number): void {
  put(chunk, x, y, z, BlockIds.air);
}

function fill(
  chunk: ChunkData,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  id: BlockId,
  onlyAir = false,
): void {
  for (let y = y0; y <= y1; y += 1) {
    for (let z = z0; z <= z1; z += 1) {
      for (let x = x0; x <= x1; x += 1) put(chunk, x, y, z, id, onlyAir);
    }
  }
}

function prepare(
  chunk: ChunkData,
  site: StructureSite,
  query: StructureTerrainQuery,
  foundation: BlockId,
): void {
  const height = footprintHeight(site.type);
  for (let dz = -site.radius; dz <= site.radius; dz += 1) {
    for (let dx = -site.radius; dx <= site.radius; dx += 1) {
      const x = site.x + dx;
      const z = site.z + dz;
      const terrain = query.sample(x, z).height;
      const floor = Math.min(terrain, site.base - 1);
      for (let y = site.base - 1; y >= Math.max(1, floor - 2); y -= 1) {
        put(chunk, x, y, z, foundation);
      }
      for (let y = site.base; y <= site.base + height; y += 1) clear(chunk, x, y, z);
    }
  }
}

function rotated(site: StructureSite, dx: number, dz: number): { x: number; z: number } {
  return site.rotation === 0
    ? { x: site.x + dx, z: site.z + dz }
    : { x: site.x + dz, z: site.z + dx };
}

function lantern(chunk: ChunkData, x: number, base: number, z: number): void {
  put(chunk, x, base + 1, z, BlockIds.timber);
  put(chunk, x, base + 2, z, BlockIds.timber);
  put(chunk, x, base + 3, z, BlockIds.torch);
}

function buildHouse(chunk: ChunkData, x: number, base: number, z: number): void {
  const half = 3;
  fill(chunk, x - half, x + half, base - 1, base - 1, z - half, z + half, BlockIds.stone);
  fill(chunk, x - half, x + half, base, base, z - half, z + half, BlockIds.planks);

  for (let y = base + 1; y <= base + 3; y += 1) {
    for (let dz = -half; dz <= half; dz += 1) {
      for (let dx = -half; dx <= half; dx += 1) {
        const edge = Math.abs(dx) === half || Math.abs(dz) === half;
        if (!edge) continue;
        const corner = Math.abs(dx) === half && Math.abs(dz) === half;
        // Painted plank panels with dark timber trim, like the reference houses.
        const wall = corner ? BlockIds.cherrylog : y === base + 3 ? BlockIds.timber : BlockIds.planks;
        put(chunk, x + dx, y, z + dz, wall);
      }
    }
  }
  // Windows and a front door.
  for (const side of [-1, 1]) {
    put(chunk, x + side * half, base + 2, z, BlockIds.glass);
    put(chunk, x, base + 2, z + side * half, BlockIds.glass);
  }
  clear(chunk, x, base + 1, z + half);
  clear(chunk, x, base + 2, z + half);

  // Stepped roof with a blossom ridge.
  for (let layer = 0; layer < 3; layer += 1) {
    const extent = half + 1 - layer;
    fill(
      chunk,
      x - extent,
      x + extent,
      base + 4 + layer,
      base + 4 + layer,
      z - extent,
      z + extent,
      layer === 2 ? BlockIds.cherryleaves : BlockIds.planks,
    );
  }
  put(chunk, x, base + 7, z, BlockIds.cherryleaves);
  put(chunk, x - half, base + 1, z + half + 1, BlockIds.wildflowers, true);
  put(chunk, x + half, base + 1, z + half + 1, BlockIds.wildflowers, true);
  lantern(chunk, x - half - 1, base, z + half + 1);
  lantern(chunk, x + half + 1, base, z + half + 1);
}

function buildVillage(chunk: ChunkData, site: StructureSite, query: StructureTerrainQuery): void {
  prepare(chunk, site, query, BlockIds.loam);
  const base = site.base;
  // Courtyard and crossing paths.
  fill(chunk, site.x - 4, site.x + 4, base, base, site.z - 4, site.z + 4, BlockIds.gravel);
  fill(chunk, site.x - 10, site.x + 10, base, base, site.z - 1, site.z + 1, BlockIds.gravel);
  fill(chunk, site.x - 1, site.x + 1, base, base, site.z - 10, site.z + 10, BlockIds.gravel);
  fill(chunk, site.x - 1, site.x + 1, base + 1, base + 1, site.z - 1, site.z + 1, BlockIds.planks);
  put(chunk, site.x, base + 1, site.z, BlockIds.glowshard);

  buildHouse(chunk, site.x - 6, base, site.z - 5);
  buildHouse(chunk, site.x + 5, base, site.z - 4);
  buildHouse(chunk, site.x, base, site.z + 6);

  for (const [dx, dz] of [
    [-9, -9],
    [9, -9],
    [-9, 9],
    [9, 9],
  ] as const) {
    lantern(chunk, site.x + dx, base, site.z + dz);
  }
  for (let dx = -8; dx <= 8; dx += 4) {
    put(chunk, site.x + dx, base + 1, site.z - 9, BlockIds.wildflowers, true);
    put(chunk, site.x + dx, base + 1, site.z + 9, BlockIds.wildflowers, true);
  }
}

function buildWatchtower(chunk: ChunkData, site: StructureSite, query: StructureTerrainQuery): void {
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
  // Battlement and beacon.
  for (let dx = -4; dx <= 4; dx += 2) {
    put(chunk, site.x + dx, base + 11, site.z - 4, BlockIds.stone);
    put(chunk, site.x + dx, base + 11, site.z + 4, BlockIds.stone);
  }
  for (let dz = -4; dz <= 4; dz += 2) {
    put(chunk, site.x - 4, base + 11, site.z + dz, BlockIds.stone);
    put(chunk, site.x + 4, base + 11, site.z + dz, BlockIds.stone);
  }
  put(chunk, site.x, base + 11, site.z, BlockIds.glowshard);
  put(chunk, site.x, base + 12, site.z, BlockIds.torch);
}

function buildShrine(chunk: ChunkData, site: StructureSite, query: StructureTerrainQuery): void {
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

function buildSeasideRuin(chunk: ChunkData, site: StructureSite, query: StructureTerrainQuery): void {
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

function buildTerraceRuin(chunk: ChunkData, site: StructureSite, query: StructureTerrainQuery): void {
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

function buildBridge(chunk: ChunkData, site: StructureSite, query: StructureTerrainQuery): void {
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

function buildSite(chunk: ChunkData, site: StructureSite, query: StructureTerrainQuery): void {
  switch (site.type) {
    case 'blossom-house':
      prepare(chunk, site, query, BlockIds.loam);
      buildHouse(chunk, site.x, site.base, site.z);
      break;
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

function intersectsChunk(site: StructureSite, chunk: ChunkData): boolean {
  const minX = chunk.cx * CHUNK_SIZE;
  const minZ = chunk.cz * CHUNK_SIZE;
  return (
    site.x + site.radius >= minX &&
    site.x - site.radius < minX + CHUNK_SIZE &&
    site.z + site.radius >= minZ &&
    site.z - site.radius < minZ + CHUNK_SIZE
  );
}

/** Write every structure that intersects this chunk. Call after trees, before heightmap. */
export function writeStructures(chunk: ChunkData, seed: number, query: StructureTerrainQuery): void {
  const spawn = spawnVillageSite(seed, query);
  if (spawn && intersectsChunk(spawn, chunk)) buildSite(chunk, spawn, query);

  const minX = chunk.cx * CHUNK_SIZE - 12;
  const maxX = chunk.cx * CHUNK_SIZE + CHUNK_SIZE + 12;
  const minZ = chunk.cz * CHUNK_SIZE - 12;
  const maxZ = chunk.cz * CHUNK_SIZE + CHUNK_SIZE + 12;
  const startCellX = Math.floor(minX / SITE_SPACING);
  const endCellX = Math.floor(maxX / SITE_SPACING);
  const startCellZ = Math.floor(minZ / SITE_SPACING);
  const endCellZ = Math.floor(maxZ / SITE_SPACING);

  for (let cellZ = startCellZ; cellZ <= endCellZ; cellZ += 1) {
    for (let cellX = startCellX; cellX <= endCellX; cellX += 1) {
      const site = siteForCell(seed, cellX, cellZ, query);
      if (!site || !intersectsChunk(site, chunk)) continue;
      if (spawn && Math.hypot(site.x - spawn.x, site.z - spawn.z) < 28) continue;
      buildSite(chunk, site, query);
    }
  }
}
