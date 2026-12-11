/**
 * Structure site data.
 *
 * A site is a type, a centre, a base height and a radius on a world-space
 * grid. This module owns the grid, the sampling that decides where a site may
 * stand, and the shared site types. Builders live in the modules beside it.
 */

import { CHUNK_HEIGHT } from '../contracts';
import { SEA_LEVEL } from './blocks';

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

export const SITE_SPACING = 48;

export function hash2(x: number, z: number, seed: number): number {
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

export function makeSite(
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

export function siteForCell(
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

export { footprintHeight };
