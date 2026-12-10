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

/** Places a flower only on solid ground with clear air above it. */
function plant(chunk: ChunkData, x: number, y: number, z: number): void {
  if (getBlockOrAir(chunk, x, y - 1, z) === BlockIds.air) return;
  put(chunk, x, y, z, BlockIds.wildflowers, true);
}

function getBlockOrAir(chunk: ChunkData, x: number, y: number, z: number): BlockId {
  const localX = x - chunk.cx * CHUNK_SIZE;
  const localZ = z - chunk.cz * CHUNK_SIZE;
  if (localX < 0 || localX >= CHUNK_SIZE || localZ < 0 || localZ >= CHUNK_SIZE) return BlockIds.air;
  if (y < 1 || y >= CHUNK_HEIGHT) return BlockIds.air;
  return getLocalBlock(chunk, localX, y, localZ);
}

const HOUSE_HALF = 3;
const HOUSE_WALL_HEIGHT = 3;
/** Dry apron around a house plot, so the plinth never ends in a sheer face. */
const PLOT_PAD = 1;

/**
 * Levels one plot to a single height: the tallest ground under it. Ground
 * below becomes a stone plinth, ground above is cut, and the air above the
 * plot is cleared. Returns the plot floor height.
 */
function preparePlot(chunk: ChunkData, centreX: number, centreZ: number, query: StructureTerrainQuery): number {
  const reach = HOUSE_HALF + PLOT_PAD;
  let base = 0;
  for (let dz = -reach; dz <= reach; dz += 1) {
    for (let dx = -reach; dx <= reach; dx += 1) {
      base = Math.max(base, query.sample(centreX + dx, centreZ + dz).height);
    }
  }
  for (let dz = -reach; dz <= reach; dz += 1) {
    for (let dx = -reach; dx <= reach; dx += 1) {
      const x = centreX + dx;
      const z = centreZ + dz;
      const terrain = Math.min(base, query.sample(x, z).height);
      for (let y = base + 1; y <= base + 16; y += 1) clear(chunk, x, y, z);
      for (let y = base; y >= Math.max(1, terrain - 1); y -= 1) put(chunk, x, y, z, BlockIds.stone);
    }
  }
  return base;
}

/**
 * A solid house: stone plinth, plank walls with framed windows and a door, and
 * a four-step gable roof with a timber ridge. Every roof block rests on the
 * wall top or on the roof layer under it, and there are no eaves to hang in
 * the air.
 */
function buildHouse(chunk: ChunkData, x: number, base: number, z: number, facing: 1 | -1): void {
  const half = HOUSE_HALF;
  // Floor and walls.
  fill(chunk, x - half, x + half, base, base, z - half, z + half, BlockIds.planks);
  for (let y = base + 1; y <= base + HOUSE_WALL_HEIGHT; y += 1) {
    for (let dz = -half; dz <= half; dz += 1) {
      for (let dx = -half; dx <= half; dx += 1) {
        const edge = Math.abs(dx) === half || Math.abs(dz) === half;
        if (!edge) continue;
        const corner = Math.abs(dx) === half && Math.abs(dz) === half;
        const wall = corner ? BlockIds.cherrylog : y === base + HOUSE_WALL_HEIGHT ? BlockIds.timber : BlockIds.planks;
        put(chunk, x + dx, y, z + dz, wall);
      }
    }
  }

  // Door: a two-block opening in the middle of the facing wall.
  const doorZ = z + facing * half;
  clear(chunk, x, base + 1, doorZ);
  clear(chunk, x, base + 2, doorZ);

  // Windows sit in the wall plane, one block clear of the corners so a frame
  // of wall blocks always surrounds them.
  for (const side of [-1, 1]) {
    put(chunk, x + side * half, base + 2, z - 1, BlockIds.glass);
    put(chunk, x + side * half, base + 2, z + 1, BlockIds.glass);
    const backZ = z - facing * half;
    put(chunk, x + side * 2, base + 2, backZ, BlockIds.glass);
    put(chunk, x + side * half, base + 2, z, BlockIds.planks);
  }

  // Gable roof along X: each layer is narrower in Z and rests on the one below.
  const roofBase = base + HOUSE_WALL_HEIGHT + 1;
  for (let layer = 0; layer < 4; layer += 1) {
    const zExtent = half - layer;
    const y = roofBase + layer;
    fill(chunk, x - half, x + half, y, y, z - zExtent, z + zExtent, layer === 3 ? BlockIds.timber : BlockIds.planks);
  }

  // A lantern by the door and flowers on the apron, both standing on stone.
  lantern(chunk, x + half + 1, base, doorZ);
  plant(chunk, x - 2, base + 1, z + facing * (half + 1));
  plant(chunk, x + 2, base + 1, z + facing * (half + 1));
}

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
      for (let y = ground + 1; y <= ground + 4; y += 1) clear(chunk, px, y, pz);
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
      for (let y = plazaY + 1; y <= plazaY + 6; y += 1) clear(chunk, x, y, z);
      for (let y = plazaY; y >= Math.max(1, terrain - 1); y -= 1) put(chunk, x, y, z, BlockIds.loam);
      const crossing = Math.abs(dx) <= 1 || Math.abs(dz) <= 1;
      put(chunk, x, plazaY, z, crossing ? BlockIds.gravel : BlockIds.meadow);
    }
  }

  // Well post in the middle of the plaza.
  fill(chunk, site.x - 1, site.x + 1, plazaY + 1, plazaY + 1, site.z - 1, site.z + 1, BlockIds.planks);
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

/**
 * Every structure that touches this chunk, the guaranteed spawn village
 * included. Trees use it to stay out of built ground, so a structure never has
 * to cut a half-grown tree away.
 */
export function collectChunkSites(
  chunk: ChunkData,
  seed: number,
  query: StructureTerrainQuery,
): StructureSite[] {
  const sites: StructureSite[] = [];
  const spawn = spawnVillageSite(seed, query);
  if (spawn && intersectsChunk(spawn, chunk)) sites.push(spawn);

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
      sites.push(site);
    }
  }
  return sites;
}

/**
 * True when a column falls inside a built site plus a margin.
 *
 * This looks up the sites around the point itself, not around a chunk, so a
 * tree that straddles a chunk border gets the same answer in both chunks and
 * is never half built.
 */
export function siteCoversPoint(
  seed: number,
  query: StructureTerrainQuery,
  x: number,
  z: number,
  margin: number,
): boolean {
  const spawn = spawnVillageSite(seed, query);
  const cellX = Math.round(x / SITE_SPACING);
  const cellZ = Math.round(z / SITE_SPACING);
  const candidates: StructureSite[] = [];
  for (let dz = -1; dz <= 1; dz += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const site = siteForCell(seed, cellX + dx, cellZ + dz, query);
      if (!site) continue;
      if (spawn && Math.hypot(site.x - spawn.x, site.z - spawn.z) < 28) continue;
      candidates.push(site);
    }
  }
  if (spawn) candidates.push(spawn);
  for (const site of candidates) {
    if (Math.hypot(site.x - x, site.z - z) <= site.radius + margin) return true;
  }
  return false;
}

/**
 * True when a block has something to hold it: solid ground under it, or a
 * block beside it on the same level. This is the same rule the world checker
 * uses, so the two always agree.
 */
function isHeld(chunk: ChunkData, x: number, y: number, z: number): boolean {
  if (getBlockOrAir(chunk, x, y - 1, z) !== BlockIds.air) return true;
  return (
    getBlockOrAir(chunk, x + 1, y, z) !== BlockIds.air ||
    getBlockOrAir(chunk, x - 1, y, z) !== BlockIds.air ||
    getBlockOrAir(chunk, x, y, z + 1) !== BlockIds.air ||
    getBlockOrAir(chunk, x, y, z - 1) !== BlockIds.air
  );
}

/**
 * Drops loose structure blocks: anything with nothing under it and nothing
 * beside it. Two blocks in from the chunk edge, so a neighbour chunk's half of
 * a wall is never mistaken for empty air. Repeated until nothing changes, so a
 * chain of loose blocks all falls away together.
 */
function dropUnsupported(chunk: ChunkData): void {
  const minX = chunk.cx * CHUNK_SIZE + 2;
  const maxX = chunk.cx * CHUNK_SIZE + CHUNK_SIZE - 3;
  const minZ = chunk.cz * CHUNK_SIZE + 2;
  const maxZ = chunk.cz * CHUNK_SIZE + CHUNK_SIZE - 3;
  for (let pass = 0; pass < 8; pass += 1) {
    let removed = 0;
    for (let y = 1; y < CHUNK_HEIGHT - 1; y += 1) {
      for (let z = minZ; z <= maxZ; z += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          if (getBlockOrAir(chunk, x, y, z) === BlockIds.air) continue;
          if (isHeld(chunk, x, y, z)) continue;
          put(chunk, x, y, z, BlockIds.air);
          removed += 1;
        }
      }
    }
    if (removed === 0) break;
  }
}

/** Write every structure that intersects this chunk. Called before trees. */
export function writeStructures(chunk: ChunkData, seed: number, query: StructureTerrainQuery): void {
  for (const site of collectChunkSites(chunk, seed, query)) buildSite(chunk, site, query);
  dropUnsupported(chunk);
}
