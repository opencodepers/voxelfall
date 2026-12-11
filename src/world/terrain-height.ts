/**
 * Height field: one broad valley floor, ridged mountains far out with saddles
 * through them, one river and the lakes that sit in the flat, a distant sea,
 * and the biome lookup for a column.
 *
 * Every term is low frequency on purpose: shape over hundreds of blocks, detail
 * over ten. That keeps the ground walkable, because the slope of a smooth field
 * is small, and it stops the terrain reading as noise.
 */

import { CHUNK_HEIGHT } from '../contracts';
import { SEA_LEVEL } from './blocks';
import { classifyBiome, moistureAt, temperatureAt } from './terrain-biomes';
import { fbm2, ridged2, smoothstep, value2 } from './terrain-noise';
import { lakeStrength, riverStrength } from './terrain-rivers';
import type { Biome, TerrainSample } from './terrain-types';

/**
 * Flat valley floor out to here, then the ridge starts to lift. The ridge has
 * to stand inside the view distance (12 chunks, fog at 190) or the horizon is
 * empty, so it starts at 130 and is at full height by 240.
 */
const VALLEY_EDGE = 130;
const RIDGE_FULL = 240;
/** How far the sea may cut below the floor, and where it is allowed to. */
const SEA_DIP = 18;
/** Water beds sit two blocks under the sea, so the water is two blocks deep. */
const BED = SEA_LEVEL - 2;
/** Only the hillside cuts a cliff riser; the meadow keeps smooth grass. */
export const CLIFF_MOUNTAIN = 0.3;

/**
 * Mountain strength, 0 on the valley floor and up to 1 on a crest. Two saddles
 * cut the ridge where a low-frequency band crosses it, so the far view has a
 * way through instead of a wall all the way round.
 */
export function mountainField(seed: number, x: number, z: number): number {
  const rise = smoothstep(VALLEY_EDGE, RIDGE_FULL, Math.hypot(x, z));
  if (rise <= 0) return 0;
  const passBand = Math.abs(value2(x * 0.0011, z * 0.0011, seed + 61) - 0.5);
  // A wide, shallow saddle: a narrow cut would give a two-block step at its edge.
  const pass = 1 - smoothstep(0.02, 0.09, passBand);
  const ridge = ridged2(x * 0.0013, z * 0.0013, seed + 51, 3);
  return rise * (1 - 0.8 * pass) * (0.25 + ridge * 0.75);
}

/** The smooth ground before any cliff riser is cut into it. */
function baseHeight(seed: number, x: number, z: number, distance: number, mountain: number, river: number): number {
  const swell = fbm2(x * 0.0012, z * 0.0012, seed + 71, 2);
  const rolling = fbm2(x * 0.004, z * 0.004, seed + 21, 3);
  const detail = fbm2(x * 0.018, z * 0.018, seed + 31, 2);
  const basin = fbm2(x * 0.0009, z * 0.0009, seed + 11, 3);

  // The valley floor: a broad shelf a few blocks above the sea, rolling gently.
  // It tilts down toward a river, so the banks are low instead of a cliff.
  let height =
    SEA_LEVEL + 5 + (swell - 0.5) * 7 + (rolling - 0.5) * 4 + (detail - 0.5) * 1.4 - river * 4;

  // The ridge lifts the far ground, so the horizon has a silhouette.
  height += mountain * 26;

  // Sea only far out, so the valley floor and the village stay dry.
  height -= smoothstep(0.44, 0.3, basin) * smoothstep(120, 300, distance) * SEA_DIP;

  // The channel is cut to the bed itself. It stops at the foot of a ridge, so a
  // river never saws a canyon through a mountain.
  if (river > 0.002 && height > BED) {
    const floorOnly = 1 - smoothstep(0.1, 0.35, mountain);
    const carveGuard = 1 - smoothstep(42, 54, height);
    const strength = Math.min(1, river * 1.25) * carveGuard * floorOnly;
    height += (BED - height) * strength;
  }

  // Lakes sit in the flat floor only: never on a ridge, and never in the ring
  // around the origin that the village and the spawn are chosen from.
  const lake =
    lakeStrength(seed, x, z) * smoothstep(80, 130, distance) * (1 - smoothstep(0.05, 0.25, mountain));
  if (lake > 0) height += (BED - height) * lake * 0.9;
  return height;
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
  const distance = Math.hypot(x, z);
  const mountain = mountainField(seed, x, z);
  const river = riverStrength(seed, x, z);

  let height = baseHeight(seed, x, z, distance, mountain, river);

  // Cliff risers: one vertical face per band crossing, three to six blocks high.
  // The ground between risers stays smooth, so a hillside is not a stair field.
  if (mountain >= CLIFF_MOUNTAIN) {
    const band = 3 + Math.floor(value2(x * 0.01, z * 0.01, seed + 91) * 4);
    const stepH = Math.floor(height / band) * band;
    const offset = height - stepH;
    if (offset > band - 1.2) height += (stepH + band - height) * smoothstep(0.3, 0.6, mountain);
  }

  const rounded = Math.max(3, Math.min(CHUNK_HEIGHT - 2, Math.floor(height)));
  const temperature = temperatureAt(seed, x, z);
  const moisture = moistureAt(seed, x, z);
  const biome = classifyBiome(rounded, mountain, temperature, moisture);

  return { height: rounded, biome, river, mountain };
}
