/**
 * Height field: continent, hills, detail, ridged mountains, river carving and
 * the biome lookup for one column.
 */

import { CHUNK_HEIGHT } from '../contracts';
import { SEA_LEVEL } from './blocks';
import { classifyBiome, moistureAt, temperatureAt } from './terrain-biomes';
import { fbm2, smoothstep, value2 } from './terrain-noise';
import { riverStrength } from './terrain-rivers';
import type { Biome, TerrainSample } from './terrain-types';

export function mountainField(seed: number, x: number, z: number): number {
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
  const temperature = temperatureAt(seed, x, z);
  const moisture = moistureAt(seed, x, z);
  const biome = classifyBiome(rounded, mountain, temperature, moisture);

  return { height: rounded, biome, river, mountain };
}
