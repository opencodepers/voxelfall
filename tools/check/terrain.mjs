/**
 * Terrain shape checker. No browser: it bundles the real world generator with
 * esbuild and measures the height field.
 *
 * Run: node tools/check/terrain.mjs
 *
 * Per seed it prints:
 *   range    lowest and highest ground over a wide square
 *   step     biggest height change between two neighbouring blocks
 *   spawn    spawn height and biome, and the height of the ground around it
 */

import { build } from 'esbuild';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const bundlePath = '/tmp/vf-terrain-check.mjs';

await build({
  entryPoints: [resolve(here, 'world-entry.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outfile: bundlePath,
  logLevel: 'warning',
});

const { findSpawn, sampleTerrain } = await import(`${bundlePath}?t=${Date.now()}`);

const SEEDS = [36657, 1, 2, 3];
/** Wide square for the range, in blocks, sampled every RANGE_STEP blocks. */
const RANGE = 600;
const RANGE_STEP = 8;
/** Square around the spawn where every single block is compared with its neighbour. */
const STEP_RADIUS = 120;

const height = (seed, x, z) => sampleTerrain(seed, x, z).height;

let failed = false;

for (const seed of SEEDS) {
  const spawn = findSpawn(seed);
  const sx = Math.floor(spawn.x);
  const sz = Math.floor(spawn.z);

  let low = Infinity;
  let high = -Infinity;
  for (let x = -RANGE; x <= RANGE; x += RANGE_STEP) {
    for (let z = -RANGE; z <= RANGE; z += RANGE_STEP) {
      const h = height(seed, x, z);
      if (h < low) low = h;
      if (h > high) high = h;
    }
  }

  let step = 0;
  let stepAt = '';
  for (let x = sx - STEP_RADIUS; x <= sx + STEP_RADIUS; x += 1) {
    for (let z = sz - STEP_RADIUS; z <= sz + STEP_RADIUS; z += 1) {
      const h = height(seed, x, z);
      for (const [dx, dz] of [
        [1, 0],
        [0, 1],
      ]) {
        const d = Math.abs(height(seed, x + dx, z + dz) - h);
        if (d > step) {
          step = d;
          stepAt = `${x},${z}`;
        }
      }
    }
  }

  // Ground around the spawn: a flat shelf reads better than a slope.
  let nearLow = Infinity;
  let nearHigh = -Infinity;
  for (let dx = -24; dx <= 24; dx += 4) {
    for (let dz = -24; dz <= 24; dz += 4) {
      const h = height(seed, sx + dx, sz + dz);
      if (h < nearLow) nearLow = h;
      if (h > nearHigh) nearHigh = h;
    }
  }

  const spawnHeight = height(seed, sx, sz);
  const onFloor = spawnHeight >= 27 && spawnHeight <= 40;
  if (!onFloor || step > 1) failed = true;

  console.log(
    `seed ${seed}: range ${low}..${high} | step ${step} at ${stepAt} | ` +
      `spawn ${sx},${sz} h${spawnHeight} ${spawn.biome} | ground within 24: ${nearLow}..${nearHigh}` +
      `${onFloor ? '' : '  SPAWN OFF FLOOR'}`,
  );
}

process.exit(failed ? 1 : 0);
