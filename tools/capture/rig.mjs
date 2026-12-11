/**
 * Camera rig. Finds a feature in the world and places the camera by rule, so a
 * frame never depends on hand-picked coordinates.
 *
 * Rules:
 *   forest   stand 20 blocks back at eye height, look at the patch centre
 *   pine     stand 30 blocks back at eye height
 *   meadow   stand 20 blocks back
 *   highland stand 20 blocks back
 *   wide     40 blocks up, 60 blocks back
 *   river    bank 25 blocks back along the channel, 12 up
 *   cliff    base of the face, 6 blocks back, 3 up
 *
 * openWorld({ seed }) bundles the generator and returns the finders.
 */

import { build } from 'esbuild';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const bundlePath = '/tmp/vf-rig.mjs';

export async function openWorld(seed) {
  await build({
    entryPoints: [resolve(here, '../check/world-entry.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    outfile: bundlePath,
    logLevel: 'warning',
  });
  const world = await import(`${bundlePath}?t=${Date.now()}`);
  const sample = (x, z) => world.sampleTerrain(seed, Math.floor(x), Math.floor(z));
  const spawn = world.findSpawn(seed);
  return { world, sample, spawn, seed };
}

/** True when any column in a square around a point is water. */
function nearWater(sample, x, z, radius) {
  for (let dz = -radius; dz <= radius; dz += 2) {
    for (let dx = -radius; dx <= radius; dx += 2) {
      if (sample(x + dx, z + dz).river > 0.35) return true;
    }
  }
  return false;
}

/** The largest inland patch of a biome: most same-biome columns in a 5x5 box. */
export function findBiomeSpot(sample, spawn, biome, range = 280) {
  const cx = Math.floor(spawn.x);
  const cz = Math.floor(spawn.z);
  let best = null;
  let bestScore = -1;
  for (let dz = -range; dz <= range; dz += 6) {
    for (let dx = -range; dx <= range; dx += 6) {
      const x = cx + dx;
      const z = cz + dz;
      if (sample(x, z).biome !== biome) continue;
      if (nearWater(sample, x, z, 40)) continue;
      let same = 0;
      let watery = 0;
      for (let oz = -2; oz <= 2; oz += 1) {
        for (let ox = -2; ox <= 2; ox += 1) {
          const s = sample(x + ox * 5, z + oz * 5);
          if (s.biome === biome) same += 1;
          if (s.river > 0.35) watery += 1;
        }
      }
      const score = same - watery * 3;
      if (score > bestScore) {
        bestScore = score;
        best = { x, z, y: sample(x, z).height, biome };
      }
    }
  }
  return best;
}

export function findRiverSpot(sample, spawn, range = 200) {
  const cx = Math.floor(spawn.x);
  const cz = Math.floor(spawn.z);
  let river = null;
  let bestWet = -1;
  for (let dz = -range; dz <= range; dz += 4) {
    for (let dx = -range; dx <= range; dx += 4) {
      const x = cx + dx;
      const z = cz + dz;
      if (sample(x, z).river < 0.6) continue;
      let wet = 0;
      for (let oz = -3; oz <= 3; oz += 1) {
        for (let ox = -3; ox <= 3; ox += 1) {
          if (sample(x + ox, z + oz).river > 0.5) wet += 1;
        }
      }
      if (wet > bestWet) {
        bestWet = wet;
        river = { x, z, wet };
      }
    }
  }
  if (!river) return null;
  let sx = 0;
  let sz = 0;
  for (let oz = -10; oz <= 10; oz += 1) {
    for (let ox = -10; ox <= 10; ox += 1) {
      if (sample(river.x + ox, river.z + oz).river < 0.5) continue;
      sx += ox;
      sz += oz;
    }
  }
  const length = Math.hypot(sx, sz) || 1;
  return { ...river, alongX: sx / length, alongZ: sz / length };
}

/** The steepest face that looks toward the spawn, so the camera stands low. */
export function findCliffSpot(sample, spawn, range = 150) {
  const cx = Math.floor(spawn.x);
  const cz = Math.floor(spawn.z);
  let cliff = null;
  let bestStep = 0;
  for (let dz = -range; dz <= range; dz += 1) {
    for (let dx = -range; dx <= range; dx += 1) {
      const x = cx + dx;
      const z = cz + dz;
      const h = sample(x, z).height;
      const sx = Math.sign(cx - x);
      const sz = Math.sign(cz - z);
      const hx = sample(x + sx, z).height;
      const hz = sample(x, z + sz).height;
      const step = Math.max(h - hx, h - hz);
      if (step > bestStep) {
        bestStep = step;
        cliff = {
          x,
          z,
          y: h,
          step,
          lowX: h - hx >= h - hz ? x + sx : x,
          lowZ: h - hx >= h - hz ? z : z + sz,
        };
      }
    }
  }
  if (cliff) cliff.lowY = sample(cliff.lowX, cliff.lowZ).height;
  return cliff;
}

/**
 * The camera for a feature, by rule. The caller sets the height from the live
 * ground, because only the running world knows its own surface.
 */
export function cameraFor(kind, spot) {
  const aim = { x: spot.x, y: (spot.y ?? 30) + 3, z: spot.z };
  if (kind === 'wide') return { offset: { x: -0.7, z: -0.7, up: 40, back: 60 }, aim };
  if (kind === 'cliff') {
    return { offset: { x: 0, z: 1, up: 3, back: 6 }, aim: { x: spot.x, y: spot.lowY + spot.step / 2, z: spot.z } };
  }
  if (kind === 'river') {
    const along = { x: spot.alongX ?? 1, z: spot.alongZ ?? 0 };
    return { offset: { x: -along.x, z: -along.z, up: 12, back: 25 }, aim: { x: spot.x, y: 26.5, z: spot.z } };
  }
  const back = { forest: 20, pine: 30, meadow: 20, highland: 20 }[kind] ?? 20;
  return { offset: { x: -0.86, z: -0.5, up: 2.5, back }, aim };
}
