/**
 * Terrain shape checker. No browser: it bundles the real world generator with
 * esbuild and measures the height field.
 *
 * Run: node tools/check/terrain.mjs
 *
 * The cliff rule: a step of 2 to 6 blocks is allowed only at a cliff riser,
 * where the mountain field is at least CLIFF_MOUNTAIN. Open ground allows a
 * step of 1. A bigger step fails, wherever it is.
 *
 * Per seed it prints:
 *   range    lowest and highest ground over a wide square
 *   risers   cliff steps found, and the biggest one
 *   open     biggest step on open ground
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

const { findSpawn, sampleTerrain, CLIFF_MOUNTAIN } = await import(`${bundlePath}?t=${Date.now()}`);

const SEEDS = [36657, 1, 2, 3];
/** Wide square for the range, in blocks, sampled every RANGE_STEP blocks. */
const RANGE = 600;
const RANGE_STEP = 8;
/** Square around the spawn where every single block is compared with its neighbour. */
const STEP_RADIUS = 120;
/** The cliff rule: the biggest allowed step at a riser, and on open ground. */
const RISER_MAX = 6;
const OPEN_MAX = 1;

let failed = false;

for (const seed of SEEDS) {
  const spawn = findSpawn(seed);
  const sx = Math.floor(spawn.x);
  const sz = Math.floor(spawn.z);

  let low = Infinity;
  let high = -Infinity;
  for (let x = -RANGE; x <= RANGE; x += RANGE_STEP) {
    for (let z = -RANGE; z <= RANGE; z += RANGE_STEP) {
      const h = sampleTerrain(seed, x, z).height;
      if (h < low) low = h;
      if (h > high) high = h;
    }
  }

  // One sample per column, reused for both neighbours.
  const side = STEP_RADIUS * 2 + 1;
  const heights = new Int16Array(side * side);
  const cliff = new Uint8Array(side * side);
  for (let dz = 0; dz < side; dz += 1) {
    for (let dx = 0; dx < side; dx += 1) {
      const sample = sampleTerrain(seed, sx - STEP_RADIUS + dx, sz - STEP_RADIUS + dz);
      const index = dz * side + dx;
      heights[index] = sample.height;
      cliff[index] = sample.mountain >= CLIFF_MOUNTAIN ? 1 : 0;
    }
  }

  let risers = 0;
  let riserMax = 0;
  let openMax = 0;
  let openAt = '';
  for (let dz = 0; dz < side; dz += 1) {
    for (let dx = 0; dx < side; dx += 1) {
      const index = dz * side + dx;
      const east = dx + 1 < side ? index + 1 : -1;
      const south = dz + 1 < side ? index + side : -1;
      for (const next of [east, south]) {
        if (next < 0) continue;
        const step = Math.abs(heights[index] - heights[next]);
        if (step <= OPEN_MAX) continue;
        if (cliff[index] || cliff[next]) {
          risers += 1;
          if (step > riserMax) riserMax = step;
          if (step > RISER_MAX) failed = true;
        } else {
          if (step > openMax) {
            openMax = step;
            openAt = `${sx - STEP_RADIUS + dx},${sz - STEP_RADIUS + dz}`;
          }
          failed = true;
        }
      }
    }
  }

  // Ground around the spawn: a flat shelf reads better than a slope.
  let nearLow = Infinity;
  let nearHigh = -Infinity;
  for (let dx = -24; dx <= 24; dx += 4) {
    for (let dz = -24; dz <= 24; dz += 4) {
      const h = sampleTerrain(seed, sx + dx, sz + dz).height;
      if (h < nearLow) nearLow = h;
      if (h > nearHigh) nearHigh = h;
    }
  }

  const spawnHeight = sampleTerrain(seed, sx, sz).height;
  const onFloor = spawnHeight >= 27 && spawnHeight <= 40;
  if (!onFloor) failed = true;

  console.log(
    `seed ${seed}: range ${low}..${high} | risers ${risers} max ${riserMax} | ` +
      `open step ${openMax}${openMax > OPEN_MAX ? ` at ${openAt}` : ''} | ` +
      `spawn ${sx},${sz} h${spawnHeight} ${spawn.biome} | ground within 24: ${nearLow}..${nearHigh}` +
      `${onFloor ? '' : '  SPAWN OFF FLOOR'}`,
  );
}

process.exit(failed ? 1 : 0);
