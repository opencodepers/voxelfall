/**
 * Structure placement: which sites exist near a point or a chunk, and the
 * chunk writer that rebuilds them. Also drops any structure block left hanging
 * after the ground under it moved.
 */

import { CHUNK_HEIGHT, CHUNK_SIZE, type ChunkData } from '../contracts';
import { BlockIds, SEA_LEVEL } from './blocks';
import { getLocalBlock, setLocalBlock } from './chunk';
import {
  SITE_SPACING,
  makeSite,
  siteForCell,
  type StructureSite,
  type StructureTerrainQuery,
} from './structures-data';
import { buildSite } from './structures-village';

const SPAWN_SITE_CACHE = new Map<number, StructureSite | null>();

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
 * included. Trees use siteCoversPoint to stay out of built ground, so a
 * structure never has to cut a half-grown tree away.
 */
export function collectChunkSites(chunk: ChunkData, seed: number, query: StructureTerrainQuery): StructureSite[] {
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
  const localX = x - chunk.cx * CHUNK_SIZE;
  const localZ = z - chunk.cz * CHUNK_SIZE;
  if (getLocalBlock(chunk, localX, y - 1, localZ) !== BlockIds.air) return true;
  return (
    getLocalBlock(chunk, localX + 1, y, localZ) !== BlockIds.air ||
    getLocalBlock(chunk, localX - 1, y, localZ) !== BlockIds.air ||
    getLocalBlock(chunk, localX, y, localZ + 1) !== BlockIds.air ||
    getLocalBlock(chunk, localX, y, localZ - 1) !== BlockIds.air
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
          const localX = x - chunk.cx * CHUNK_SIZE;
          const localZ = z - chunk.cz * CHUNK_SIZE;
          if (getLocalBlock(chunk, localX, y, localZ) === BlockIds.air) continue;
          if (isHeld(chunk, x, y, z)) continue;
          setLocalBlock(chunk, localX, y, localZ, BlockIds.air);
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
