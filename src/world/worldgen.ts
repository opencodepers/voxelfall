/**
 * Deterministic phase 2 world generation.
 *
 * Heightfield continents, two warped river valleys, mountain ranges with snow
 * caps, biome fields, caves, ravines, ores, trees and flowers. Same seed gives
 * the same world on every machine.
 */

import { CHUNK_HEIGHT, CHUNK_SIZE, type BlockId, type ChunkData } from '../contracts';
import { BlockIds, SEA_LEVEL } from './blocks';
import { createChunkData, getLocalBlock, recomputeHeightmap, setLocalBlock } from './chunk';
import {
  findStructureSiteNear,
  siteCoversPoint,
  spawnVillageSite,
  writeStructures,
  type StructureTerrainQuery,
} from './structures';

export type Biome = 'ocean' | 'shore' | 'meadow' | 'forest' | 'cherry' | 'desert' | 'snow' | 'mountain' | 'peak';

export interface TerrainSample {
  readonly height: number;
  readonly biome: Biome;
  readonly river: number;
  readonly mountain: number;
}

export interface SpawnPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly biome: Biome;
}

// ---------------------------------------------------------------------------
// Noise
// ---------------------------------------------------------------------------

function hash2(x: number, z: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function hash3(x: number, y: number, z: number, seed: number): number {
  let h =
    Math.imul(x, 374761393) ^
    Math.imul(y, 3266489917) ^
    Math.imul(z, 668265263) ^
    Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  if (edge0 === edge1) return value < edge0 ? 0 : 1;
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return smooth(t);
}

function value2(x: number, z: number, seed: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const tx = smooth(x - x0);
  const tz = smooth(z - z0);
  const a = hash2(x0, z0, seed);
  const b = hash2(x0 + 1, z0, seed);
  const c = hash2(x0, z0 + 1, seed);
  const d = hash2(x0 + 1, z0 + 1, seed);
  return (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * tz;
}

function fbm2(x: number, z: number, seed: number, octaves: number): number {
  let value = 0;
  let amplitude = 1;
  let total = 0;
  let frequency = 1;
  for (let octave = 0; octave < octaves; octave += 1) {
    value += value2(x * frequency, z * frequency, seed + octave * 137) * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    frequency *= 2.05;
  }
  return value / total;
}

function value3(x: number, y: number, z: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  const tx = smooth(x - x0);
  const ty = smooth(y - y0);
  const tz = smooth(z - z0);
  const c000 = hash3(x0, y0, z0, seed);
  const c100 = hash3(x0 + 1, y0, z0, seed);
  const c010 = hash3(x0, y0 + 1, z0, seed);
  const c110 = hash3(x0 + 1, y0 + 1, z0, seed);
  const c001 = hash3(x0, y0, z0 + 1, seed);
  const c101 = hash3(x0 + 1, y0, z0 + 1, seed);
  const c011 = hash3(x0, y0 + 1, z0 + 1, seed);
  const c111 = hash3(x0 + 1, y0 + 1, z0 + 1, seed);
  const x00 = c000 + (c100 - c000) * tx;
  const x10 = c010 + (c110 - c010) * tx;
  const x01 = c001 + (c101 - c001) * tx;
  const x11 = c011 + (c111 - c011) * tx;
  const y0v = x00 + (x10 - x00) * ty;
  const y1v = x01 + (x11 - x01) * ty;
  return y0v + (y1v - y0v) * tz;
}

// ---------------------------------------------------------------------------
// Terrain fields
// ---------------------------------------------------------------------------

function riverStrength(seed: number, x: number, z: number): number {
  const warpX = x + (value2(x * 0.0032, z * 0.0032, seed + 61) - 0.5) * 110;
  const warpZ = z + (value2(x * 0.0032 + 41, z * 0.0032 - 19, seed + 62) - 0.5) * 110;
  const riverA = Math.abs(value2(warpX * 0.0021, warpZ * 0.0021, seed + 71) - 0.5) * 2;
  const riverB = Math.abs(value2(warpX * 0.0019 + 33, warpZ * 0.0019 - 27, seed + 81) - 0.5) * 2;
  const nearest = Math.min(riverA, riverB);
  return 1 - smoothstep(0.0, 0.14, nearest);
}

function mountainField(seed: number, x: number, z: number): number {
  const band = smoothstep(0.5, 0.72, fbm2(x * 0.0017, z * 0.0017, seed + 41, 3));
  const ridge = 1 - Math.abs(value2(x * 0.0085, z * 0.0085, seed + 51) * 2 - 1);
  return band * (0.35 + ridge * 0.65);
}

export function biomeAt(seed: number, x: number, z: number): Biome {
  return sampleTerrain(seed, x, z).biome;
}

export function heightAt(seed: number, x: number, z: number): number {
  return sampleTerrain(seed, x, z).height;
}

export function sampleTerrain(seed: number, worldX: number, worldZ: number): TerrainSample {
  const x = Math.floor(worldX);
  const z = Math.floor(worldZ);
  const continent = fbm2(x * 0.0011, z * 0.0011, seed + 11, 4);
  const hills = fbm2(x * 0.007, z * 0.007, seed + 21, 3);
  const detail = fbm2(x * 0.026, z * 0.026, seed + 31, 2);
  const mountain = mountainField(seed, x, z);
  const river = riverStrength(seed, x, z);

  let height: number;
  if (continent < 0.46) {
    const depth = smoothstep(0.46, 0.3, continent);
    height = SEA_LEVEL - 3 - depth * 14 + (detail - 0.5) * 2;
  } else {
    height = SEA_LEVEL + (continent - 0.46) * 56 + (hills - 0.5) * 11 + (detail - 0.5) * 3.5;
    height += mountain * mountain * 34;
  }

  if (river > 0.002 && height > SEA_LEVEL - 4) {
    const carveGuard = 1 - smoothstep(42, 54, height);
    const bed = SEA_LEVEL - 3;
    const strength = Math.min(1, river * 1.25) * carveGuard;
    height = height + (bed - height) * strength * 0.94;
  }

  const rounded = Math.max(3, Math.min(CHUNK_HEIGHT - 2, Math.floor(height)));
  const temperature = fbm2(x * 0.0021, z * 0.0021, seed + 91, 3);
  const moisture = fbm2(x * 0.0024, z * 0.0024, seed + 101, 3);

  let biome: Biome;
  if (rounded <= SEA_LEVEL - 1) biome = 'ocean';
  else if (rounded <= SEA_LEVEL + 2) biome = 'shore';
  else if (rounded >= 52) biome = 'peak';
  else if (rounded >= 42 || mountain > 0.7) biome = 'mountain';
  else if (temperature < 0.33) biome = 'snow';
  else if (temperature > 0.64 && moisture < 0.42) biome = 'desert';
  else if (moisture > 0.52 && temperature > 0.36 && temperature < 0.64) biome = 'cherry';
  else if (moisture > 0.5) biome = 'forest';
  else biome = 'meadow';

  return { height: rounded, biome, river, mountain };
}

// ---------------------------------------------------------------------------
// Block palettes per biome
// ---------------------------------------------------------------------------

function topBlock(biome: Biome, height: number, seed: number, x: number, z: number): number {
  switch (biome) {
    case 'ocean':
      return height > SEA_LEVEL - 7 ? BlockIds.dune : hash2(x, z, seed + 211) > 0.5 ? BlockIds.gravel : BlockIds.stone;
    case 'shore':
      return BlockIds.dune;
    case 'desert':
      return BlockIds.dune;
    case 'snow':
      return BlockIds.snowgrass;
    case 'mountain':
      return height > 48 ? BlockIds.snow : hash2(x, z, seed + 212) > 0.85 ? BlockIds.gravel : BlockIds.stone;
    case 'peak':
      return BlockIds.snow;
    default:
      return BlockIds.meadow;
  }
}

function subBlock(biome: Biome): number {
  switch (biome) {
    case 'desert':
    case 'shore':
      return BlockIds.sandstone;
    case 'snow':
      return BlockIds.loam;
    case 'mountain':
    case 'peak':
      return BlockIds.stone;
    default:
      return BlockIds.loam;
  }
}

function isCave(seed: number, x: number, y: number, z: number): boolean {
  if (y < 3) return false;
  const n1 = value3(x * 0.043, y * 0.065, z * 0.043, seed + 201);
  const n2 = value3(x * 0.043, y * 0.065, z * 0.043, seed + 211);
  if (n1 > 0.7) return true;
  return Math.abs(n1 - 0.5) < 0.052 && Math.abs(n2 - 0.5) < 0.07;
}

function isRavine(seed: number, x: number, z: number): boolean {
  const field = Math.abs(fbm2(x * 0.0032, z * 0.0032, seed + 301, 2) - 0.5);
  return field < 0.0035;
}

// ---------------------------------------------------------------------------
// Trees
// ---------------------------------------------------------------------------

/**
 * Tree shapes. Each kind is a trunk plus a solid canopy volume: no random
 * holes, so no leaf block can end up with no neighbour, and the crown always
 * wraps the top of the trunk.
 */
type TreeKind = 'oak' | 'birch' | 'pine' | 'cherry' | 'cactus';

interface TreeBlock {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly id: BlockId;
}

function place(
  chunk: ChunkData,
  worldX: number,
  worldY: number,
  worldZ: number,
  id: BlockId,
  onlyAir: boolean,
): void {
  const localX = worldX - chunk.cx * CHUNK_SIZE;
  const localZ = worldZ - chunk.cz * CHUNK_SIZE;
  if (localX < 0 || localX >= CHUNK_SIZE || localZ < 0 || localZ >= CHUNK_SIZE) return;
  if (worldY < 0 || worldY >= CHUNK_HEIGHT) return;
  if (onlyAir && getLocalBlock(chunk, localX, worldY, localZ) !== BlockIds.air) return;
  setLocalBlock(chunk, localX, worldY, localZ, id);
}

const TREE_LOG: Record<Exclude<TreeKind, 'cactus'>, BlockId> = {
  oak: BlockIds.timber,
  birch: BlockIds.timber,
  pine: BlockIds.timber,
  cherry: BlockIds.cherrylog,
};

const TREE_LEAF: Record<Exclude<TreeKind, 'cactus'>, BlockId> = {
  oak: BlockIds.canopy,
  birch: BlockIds.canopy,
  pine: BlockIds.canopy,
  cherry: BlockIds.cherryleaves,
};

interface TreeShape {
  readonly trunk: number;
  /** Canopy horizontal radius. */
  readonly radius: number;
  /** Canopy height, so the blob is round rather than a flat plate. */
  readonly height: number;
  /** Where the canopy starts, as a fraction of the trunk length. */
  readonly skirt: number;
  /** 1 = round blob, 0 = cone (pine). */
  readonly roundness: number;
}

function treeShape(kind: Exclude<TreeKind, 'cactus'>, variance: number): TreeShape {
  switch (kind) {
    case 'birch':
      return { trunk: 6 + Math.floor(variance * 2), radius: 2.0, height: 3.8, skirt: 0.42, roundness: 1 };
    case 'pine':
      return { trunk: 8 + Math.floor(variance * 3), radius: 2.4, height: 6.4, skirt: 0.2, roundness: 0 };
    case 'cherry':
      return { trunk: 4 + Math.floor(variance * 2), radius: 3.0, height: 3.6, skirt: 0.4, roundness: 1 };
    default:
      return { trunk: 5 + Math.floor(variance * 3), radius: 2.4, height: 4.0, skirt: 0.45, roundness: 1 };
  }
}

/** Builds the block list for one tree, already pruned so nothing floats. */
function planTree(
  seed: number,
  originX: number,
  groundY: number,
  originZ: number,
  kind: TreeKind,
): TreeBlock[] {
  const cells = new Map<string, BlockId>();
  const keyOf = (x: number, y: number, z: number): string => `${x},${y},${z}`;
  const set = (x: number, y: number, z: number, id: BlockId): void => {
    cells.set(keyOf(x, y, z), id);
  };
  const variance = hash2(originX, originZ, seed + 321);

  if (kind === 'cactus') {
    const height = 2 + Math.floor(variance * 3);
    for (let dy = 1; dy <= height; dy += 1) set(originX, groundY + dy, originZ, BlockIds.cactus);
    return [...cells].map(([key, id]) => {
      const [x, y, z] = key.split(',').map(Number) as [number, number, number];
      return { x, y, z, id };
    });
  }

  const log = TREE_LOG[kind];
  const leaf = TREE_LEAF[kind];
  const shape = treeShape(kind, variance);
  const canopyBottom = groundY + Math.max(2, Math.round(shape.trunk * shape.skirt));
  const canopyTop = canopyBottom + shape.height;
  // The trunk always ends inside the canopy, never poking out of the top.
  const trunkTop = Math.min(groundY + shape.trunk, canopyTop - 2);

  for (let dy = 1; dy <= trunkTop - groundY; dy += 1) set(originX, groundY + dy, originZ, log);

  // Solid canopy volume. Every cell inside the shape is filled, so no leaf is
  // isolated and the top of the trunk is always buried in leaves.
  const centreY = (canopyBottom + canopyTop) / 2;
  const rx = shape.radius;
  const ry = shape.height * 0.5;
  const reach = Math.ceil(Math.max(rx, ry + Math.abs(centreY - trunkTop))) + 1;
  for (let dy = -reach; dy <= reach; dy += 1) {
    const y = Math.round(centreY) + dy;
    if (y <= groundY + 1) continue;
    for (let dx = -Math.ceil(rx); dx <= Math.ceil(rx); dx += 1) {
      for (let dz = -Math.ceil(rx); dz <= Math.ceil(rx); dz += 1) {
        const horizontal = Math.hypot(dx, dz) / rx;
        let vertical: number;
        if (shape.roundness >= 1) {
          vertical = Math.abs(y - centreY) / ry;
        } else {
          // Pine: a cone that narrows toward the top, with a full skirt.
          const t = Math.max(0, Math.min(1, 1 - (y - (centreY - ry)) / (2 * ry)));
          vertical = horizontal > t ? 2 : 0;
        }
        if (horizontal * horizontal + vertical * vertical > 1.02) continue;
        if (chainHas(cells, originX + dx, y, originZ + dz)) continue;
        set(originX + dx, y, originZ + dz, leaf);
      }
    }
  }

  // Cherry trees droop: pull the skirt one block down where it still touches.
  if (kind === 'cherry') {
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        if (dx === 0 && dz === 0) continue;
        const y = Math.round(centreY - ry);
        if (chainHas(cells, originX + dx, y, originZ + dz)) continue;
        set(originX + dx, y, originZ + dz, leaf);
      }
    }
  }

  // Roots: a bark block in the ground under the trunk and two bark pads on the
  // flat ground beside it, so the tree meets the terrain instead of hovering.
  set(originX, groundY, originZ, log);
  for (const [dx, dz] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    if (hash3(originX + dx, groundY, originZ + dz, seed + 333) < 0.55) continue;
    const neighbour = sampleTerrain(seed, originX + dx, originZ + dz).height;
    if (neighbour < groundY - 1 || neighbour > groundY) continue;
    set(originX + dx, groundY, originZ + dz, log);
  }

  // Keep only what the trunk can reach, and drop leaf tips that hang from a
  // single neighbour: nothing in the tree may float.
  let kept = pruneToTrunk(cells, log, originX, originZ);
  for (let pass = 0; pass < 4; pass += 1) {
    const next = pruneUnsupported(kept);
    if (next.size === kept.size) break;
    kept = pruneToTrunk(next, log, originX, originZ);
  }
  return [...kept].map(([key, id]) => {
    const [x, y, z] = key.split(',').map(Number) as [number, number, number];
    return { x, y, z, id };
  });
}

function chainHas(cells: Map<string, BlockId>, x: number, y: number, z: number): boolean {
  return cells.has(`${x},${y},${z}`);
}

/**
 * Drops leaves with no block under them and no block beside them. A leaf that
 * hangs from one neighbour above reads as a floating sprite in game.
 */
function pruneUnsupported(cells: Map<string, BlockId>): Map<string, BlockId> {
  const result = new Map(cells);
  for (const [key] of cells) {
    const [x, y, z] = key.split(',').map(Number) as [number, number, number];
    const supportedBy = [
      `${x},${y - 1},${z}`,
      `${x + 1},${y},${z}`,
      `${x - 1},${y},${z}`,
      `${x},${y},${z + 1}`,
      `${x},${y},${z - 1}`,
    ].some((neighbour) => cells.has(neighbour));
    if (!supportedBy) result.delete(key);
  }
  return result;
}

/** Flood fill from the lowest trunk block through face neighbours. */
function pruneToTrunk(
  cells: Map<string, BlockId>,
  log: BlockId,
  originX: number,
  originZ: number,
): Map<string, BlockId> {
  const start = [...cells.entries()].find(([key, id]) => {
    const [x, , z] = key.split(',').map(Number) as [number, number, number];
    return id === log && x === originX && z === originZ;
  });
  if (!start) return cells;
  const kept = new Map<string, BlockId>();
  const queue = [start[0]];
  kept.set(start[0], start[1]);
  const offsets = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ] as const;
  while (queue.length > 0) {
    const key = queue.pop() as string;
    const [x, y, z] = key.split(',').map(Number) as [number, number, number];
    for (const [dx, dy, dz] of offsets) {
      const nextKey = `${x + dx},${y + dy},${z + dz}`;
      if (kept.has(nextKey)) continue;
      const id = cells.get(nextKey);
      if (id === undefined) continue;
      kept.set(nextKey, id);
      queue.push(nextKey);
    }
  }
  return kept;
}

function writeTree(chunk: ChunkData, seed: number, originX: number, groundY: number, originZ: number, kind: TreeKind): void {
  for (const block of planTree(seed, originX, groundY, originZ, kind)) {
    // Leaves only fill air; bark may take the turf block so the root is sunk in.
    const leaf = block.id === BlockIds.canopy || block.id === BlockIds.cherryleaves;
    place(chunk, block.x, block.y, block.z, block.id, leaf);
  }
}

function treeKindFor(biome: Biome, seed: number, x: number, z: number): TreeKind | null {
  switch (biome) {
    case 'cherry':
      return 'cherry';
    case 'forest':
      return hash2(x, z, seed + 371) > 0.55 ? 'birch' : 'oak';
    case 'meadow':
      return hash2(x, z, seed + 372) > 0.72 ? 'birch' : 'oak';
    case 'snow':
    case 'mountain':
      return 'pine';
    case 'desert':
      return 'cactus';
    default:
      return null;
  }
}

function densityFor(biome: Biome): number {
  switch (biome) {
    case 'cherry':
      return 0.38;
    case 'forest':
      return 0.34;
    case 'meadow':
      return 0.045;
    case 'snow':
      return 0.06;
    case 'mountain':
      return 0.03;
    case 'desert':
      return 0.05;
    default:
      return 0;
  }
}

function addTrees(chunk: ChunkData, seed: number, blocked: (x: number, z: number) => boolean): void {
  const cellSize = 5;
  const margin = 5;
  const minX = chunk.cx * CHUNK_SIZE - margin;
  const maxX = chunk.cx * CHUNK_SIZE + CHUNK_SIZE + margin;
  const minZ = chunk.cz * CHUNK_SIZE - margin;
  const maxZ = chunk.cz * CHUNK_SIZE + CHUNK_SIZE + margin;
  const startCellX = Math.floor(minX / cellSize);
  const endCellX = Math.floor(maxX / cellSize);
  const startCellZ = Math.floor(minZ / cellSize);
  const endCellZ = Math.floor(maxZ / cellSize);

  for (let cellX = startCellX; cellX <= endCellX; cellX += 1) {
    for (let cellZ = startCellZ; cellZ <= endCellZ; cellZ += 1) {
      const roll = hash2(cellX, cellZ, seed + 341);
      const originX = cellX * cellSize + Math.floor(hash2(cellX, cellZ, seed + 351) * cellSize);
      const originZ = cellZ * cellSize + Math.floor(hash2(cellX, cellZ, seed + 361) * cellSize);
      const sample = sampleTerrain(seed, originX, originZ);
      if (sample.height <= SEA_LEVEL + 1) continue;
      if (sample.biome === 'ocean' || sample.biome === 'shore' || sample.biome === 'peak') continue;
      if (roll > densityFor(sample.biome)) continue;
      if (blocked(originX, originZ)) continue;

      const slope =
        Math.abs(heightAt(seed, originX + 2, originZ) - sample.height) +
        Math.abs(heightAt(seed, originX, originZ + 2) - sample.height);
      if (slope > 3) continue;

      const kind = treeKindFor(sample.biome, seed, originX, originZ);
      if (!kind) continue;
      writeTree(chunk, seed, originX, sample.height, originZ, kind);
    }
  }
}

// ---------------------------------------------------------------------------
// Chunk generation
// ---------------------------------------------------------------------------

export function generateChunk(seed: number, cx: number, cy: number, cz: number): ChunkData {
  const chunk = createChunkData(cx, cy, cz);

  for (let localZ = 0; localZ < CHUNK_SIZE; localZ += 1) {
    for (let localX = 0; localX < CHUNK_SIZE; localX += 1) {
      const worldX = cx * CHUNK_SIZE + localX;
      const worldZ = cz * CHUNK_SIZE + localZ;
      const sample = sampleTerrain(seed, worldX, worldZ);
      const height = sample.height;
      const top = topBlock(sample.biome, height, seed, worldX, worldZ);
      const sub = subBlock(sample.biome);
      const ravine = isRavine(seed, worldX, worldZ) && height > SEA_LEVEL + 2;

      for (let y = 0; y <= height; y += 1) {
        let block: number;
        if (y === 0) block = BlockIds.deeprock;
        else if (y <= 3) block = BlockIds.basalt;
        else if (y === height) block = top;
        else if (y >= height - 3) block = sample.biome === 'ocean' ? BlockIds.stone : sub;
        else block = BlockIds.stone;

        if (block === BlockIds.stone && y < height - 3) {
          const ore = hash3(worldX, y, worldZ, seed + 401);
          if (y < 34 && ore > 0.988) block = BlockIds.coal;
          else if (y < 26 && ore > 0.995) block = BlockIds.ferrite;
          else if (y < 18 && ore > 0.9985) block = BlockIds.emberore;
        }

        if (y > 3 && y < height - 2) {
          const carve = (ravine && y > height - 22) || isCave(seed, worldX, y, worldZ);
          if (carve) block = BlockIds.air;
        }
        if (block === BlockIds.air && y <= 5) block = BlockIds.lava;

        setLocalBlock(chunk, localX, y, localZ, block);
      }

      for (let y = height + 1; y <= SEA_LEVEL; y += 1) {
        setLocalBlock(chunk, localX, y, localZ, BlockIds.brine);
      }
    }
  }

  // Structures first, then trees, then flowers. Nothing is cut away after it
  // is placed, so a structure can never leave half a tree behind. Trees stay
  // clear of every site footprint instead.
  const structureQuery: StructureTerrainQuery = { sample: (x, z) => sampleTerrain(seed, x, z) };
  writeStructures(chunk, seed, structureQuery);
  addTrees(chunk, seed, (x, z) => siteCoversPoint(seed, structureQuery, x, z, 5));

  // Flowers and grass clumps on open meadow and cherry ground. Each one sits
  // on solid turf with clear air above, so none can hang in the air.
  for (let localZ = 0; localZ < CHUNK_SIZE; localZ += 1) {
    for (let localX = 0; localX < CHUNK_SIZE; localX += 1) {
      const worldX = cx * CHUNK_SIZE + localX;
      const worldZ = cz * CHUNK_SIZE + localZ;
      const sample = sampleTerrain(seed, worldX, worldZ);
      if (sample.biome !== 'meadow' && sample.biome !== 'cherry' && sample.biome !== 'forest') continue;
      const top = getLocalBlock(chunk, localX, sample.height, localZ);
      if (top !== BlockIds.meadow) continue;
      if (getLocalBlock(chunk, localX, sample.height + 1, localZ) !== BlockIds.air) continue;
      if (getLocalBlock(chunk, localX, sample.height + 2, localZ) !== BlockIds.air) continue;
      if (hash2(worldX, worldZ, seed + 411) > 0.08) continue;
      setLocalBlock(chunk, localX, sample.height + 1, localZ, BlockIds.wildflowers);
    }
  }

  recomputeHeightmap(chunk);
  return chunk;
}

// ---------------------------------------------------------------------------
// Spawn
// ---------------------------------------------------------------------------

function nearbyWater(seed: number, x: number, z: number): boolean {
  for (let angle = 0; angle < 6; angle += 1) {
    const radians = (angle / 6) * Math.PI * 2;
    for (const distance of [22, 38]) {
      if (heightAt(seed, x + Math.cos(radians) * distance, z + Math.sin(radians) * distance) < SEA_LEVEL) {
        return true;
      }
    }
  }
  return false;
}

function nearbyMountain(seed: number, x: number, z: number): number {
  let best = 0;
  for (let angle = 0; angle < 8; angle += 1) {
    const radians = (angle / 8) * Math.PI * 2;
    const height = heightAt(seed, x + Math.cos(radians) * 100, z + Math.sin(radians) * 100);
    if (height > best) best = height;
  }
  return best;
}

/** True when a generated tree trunk would stand within a few blocks of a spot. */
function treeNear(seed: number, x: number, z: number, radius: number): boolean {
  const cellSize = 5;
  const startX = Math.floor((x - radius) / cellSize);
  const endX = Math.floor((x + radius) / cellSize);
  const startZ = Math.floor((z - radius) / cellSize);
  const endZ = Math.floor((z + radius) / cellSize);
  for (let cellX = startX; cellX <= endX; cellX += 1) {
    for (let cellZ = startZ; cellZ <= endZ; cellZ += 1) {
      const roll = hash2(cellX, cellZ, seed + 341);
      const originX = cellX * cellSize + Math.floor(hash2(cellX, cellZ, seed + 351) * cellSize);
      const originZ = cellZ * cellSize + Math.floor(hash2(cellX, cellZ, seed + 361) * cellSize);
      const sample = sampleTerrain(seed, originX, originZ);
      if (sample.height <= SEA_LEVEL + 1) continue;
      if (roll > densityFor(sample.biome)) continue;
      if (Math.abs(originX - x) <= radius && Math.abs(originZ - z) <= radius) return true;
    }
  }
  return false;
}

export function findSpawn(seed: number): SpawnPoint {
  const structureQuery: StructureTerrainQuery = { sample: (x, z) => sampleTerrain(seed, x, z) };
  const village = spawnVillageSite(seed, structureQuery) ?? findStructureSiteNear(seed, 0, 0, 160, structureQuery);
  let bestScore = -Infinity;
  let bestX = 8;
  let bestZ = 8;
  let bestHeight = heightAt(seed, 8, 8);
  let bestBiome = biomeAt(seed, 8, 8);

  const radius = 512;
  const step = 64;
  for (let x = -radius; x <= radius; x += step) {
    for (let z = -radius; z <= radius; z += step) {
      const sample = sampleTerrain(seed, x, z);
      if (sample.height < SEA_LEVEL + 2 || sample.height > 46) continue;
      if (sample.biome === 'ocean' || sample.biome === 'shore' || sample.biome === 'peak') continue;
      if (treeNear(seed, x, z, 2)) continue;

      let score = 0;
      if (sample.biome === 'cherry') score += 120;
      else if (sample.biome === 'forest') score += 55;
      else if (sample.biome === 'meadow') score += 35;
      else if (sample.biome === 'snow') score += 10;
      if (sample.river > 0.05) score -= 20;
      if (nearbyWater(seed, x, z)) score += 90;
      if (nearbyMountain(seed, x, z) > SEA_LEVEL + 20) score += 50;
      let low = sample.height;
      let high = sample.height;
      let sum = 0;
      for (let direction = 0; direction < 8; direction += 1) {
        const radians = (direction / 8) * Math.PI * 2;
        const neighbourHeight = heightAt(seed, x + Math.cos(radians) * 16, z + Math.sin(radians) * 16);
        low = Math.min(low, neighbourHeight);
        high = Math.max(high, neighbourHeight);
        sum += neighbourHeight;
      }
      score -= Math.max(0, high - low - 4) * 3;
      // Prefer a local rise: it gives the spawn a view over the valley.
      score += (sample.height - sum / 8) * 6;
      score -= Math.hypot(x, z) / 55;
      if (village) {
        score += Math.max(0, 160 - Math.hypot(x - village.x, z - village.z)) * 1.2;
      }

      if (score > bestScore) {
        bestScore = score;
        bestX = x;
        bestZ = z;
        bestHeight = sample.height;
        bestBiome = sample.biome;
      }
    }
  }

  // Put the player just outside the guaranteed village footprint, on dry land.
  let yaw = 0;
  let villageView = false;
  if (village) {
    let villageSpawn: { x: number; z: number; height: number; biome: Biome } | null = null;
    let villageScore = -Infinity;
    for (let dx = -70; dx <= 70; dx += 3) {
      for (let dz = -70; dz <= 70; dz += 3) {
        const x = village.x + dx;
        const z = village.z + dz;
        const distance = Math.hypot(dx, dz);
        // Stand well back: 40 to 60 blocks out, so the first frame shows the
        // houses across open meadow instead of squeezing between two walls.
        if (distance < Math.max(village.radius + 18, 40) || distance > 70) continue;
        const height = heightAt(seed, x, z);
        const biome = biomeAt(seed, x, z);
        if (height <= SEA_LEVEL + 1 || biome === 'ocean' || biome === 'shore' || biome === 'peak') continue;
        let score = 100 - Math.abs(distance - 52) * 1.6;
        if (biome === 'cherry') score += 45;
        else if (biome === 'meadow') score += 36;
        else if (biome === 'forest') score += 26;
        else if (biome === 'snow') score += 4;
        else if (biome === 'mountain') score -= 30;
        score -= Math.abs(height - (SEA_LEVEL + 6)) * 0.35;
        if (nearbyWater(seed, x, z)) score += 32;
        if (nearbyMountain(seed, x, z) > SEA_LEVEL + 20) score += 34;
        // Keep the opening shot clear: no trunk or canopy on the spawn itself.
        if (treeNear(seed, x, z, 8)) continue;
        // A rough slope makes a bad footing; a flat shelf reads better.
        const slope = Math.max(
          Math.abs(height - heightAt(seed, x + 3, z)),
          Math.abs(height - heightAt(seed, x - 3, z)),
          Math.abs(height - heightAt(seed, x, z + 3)),
          Math.abs(height - heightAt(seed, x, z - 3)),
        );
        score -= slope * 2.2;
        // A hill between the player and the village hides the first impression.
        for (const step of [8, 16, 24]) {
          const t = step / Math.max(1, distance);
          const midX = x + (village.x - x) * t;
          const midZ = z + (village.z - z) * t;
          if (heightAt(seed, midX, midZ) > height + 4) score -= 18;
        }
        if (score > villageScore) {
          villageScore = score;
          villageSpawn = { x, z, height, biome };
        }
      }
    }
    if (villageSpawn) {
      bestX = villageSpawn.x;
      bestZ = villageSpawn.z;
      bestHeight = villageSpawn.height;
      bestBiome = villageSpawn.biome;
      // Look back at the village: the first frame should show a built world.
      yaw = Math.atan2(-(village.x - bestX), -(village.z - bestZ));
      villageView = true;
    }
  }

  // Face the nearest water if there is any: it opens the view toward the valley.
  let waterAngle = -1;
  let waterScore = -Infinity;
  for (let angle = 0; angle < 16; angle += 1) {
    const radians = (angle / 16) * Math.PI * 2;
    let waterDistance = 0;
    for (let distance = 6; distance <= 54; distance += 6) {
      const h = heightAt(seed, bestX + Math.cos(radians) * distance, bestZ + Math.sin(radians) * distance);
      if (h < SEA_LEVEL - 1) {
        waterDistance = distance;
        break;
      }
    }
    if (waterDistance === 0) continue;
    // Prefer water that opens toward a high ridge; it gives the best vista.
    const farHeight = heightAt(seed, bestX + Math.cos(radians) * 110, bestZ + Math.sin(radians) * 110);
    const score = -waterDistance + farHeight * 1.2 + (farHeight > SEA_LEVEL + 20 ? 40 : 0);
    if (score > waterScore) {
      waterScore = score;
      waterAngle = angle;
    }
  }

  if (villageView) {
    // Keep the village in the opening shot.
  } else if (waterAngle >= 0) {
    const radians = (waterAngle / 16) * Math.PI * 2;
    yaw = Math.atan2(-Math.cos(radians), -Math.sin(radians));
  } else {
    let highest = 0;
    for (let angle = 0; angle < 12; angle += 1) {
      const radians = (angle / 12) * Math.PI * 2;
      const h = heightAt(seed, bestX + Math.cos(radians) * 110, bestZ + Math.sin(radians) * 110);
      if (h > highest) {
        highest = h;
        yaw = Math.atan2(-Math.cos(radians), -Math.sin(radians));
      }
    }
  }

  return {
    x: bestX + 0.5,
    y: bestHeight + 1.1,
    z: bestZ + 0.5,
    yaw,
    biome: bestBiome,
  };
}
