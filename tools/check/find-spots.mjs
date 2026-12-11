/**
 * Finds capture spots once and writes them to tools/capture/spots.json, so the
 * harness never scans the world again.
 *
 * Run: node tools/check/find-spots.mjs [seed]
 *
 * river: the densest water channel, with the unit direction along it.
 * cliff: the biggest face that looks back toward the valley.
 */

import { build } from 'esbuild';
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '../capture/spots.json');
const bundlePath = '/tmp/vf-spots.mjs';

await build({
  entryPoints: [resolve(here, 'world-entry.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outfile: bundlePath,
  logLevel: 'warning',
});

const { findSpawn, sampleTerrain } = await import(`${bundlePath}?t=${Date.now()}`);
const seed = Number(process.argv[2] ?? 36657);
const spawn = findSpawn(seed);
const cx = Math.floor(spawn.x);
const cz = Math.floor(spawn.z);
const RANGE = 160;

const height = (x, z) => sampleTerrain(seed, x, z).height;

// Water: the column with the most wet neighbours in a 5x5 window.
let river = null;
let bestWater = -1;
for (let dz = -RANGE; dz <= RANGE; dz += 2) {
  for (let dx = -RANGE; dx <= RANGE; dx += 2) {
    const x = cx + dx;
    const z = cz + dz;
    if (sampleTerrain(seed, x, z).river < 0.6) continue;
    let wet = 0;
    for (let oz = -2; oz <= 2; oz += 1) {
      for (let ox = -2; ox <= 2; ox += 1) {
        if (sampleTerrain(seed, x + ox, z + oz).river > 0.5) wet += 1;
      }
    }
    if (wet > bestWater) {
      bestWater = wet;
      river = { x, z, wet };
    }
  }
}

if (river) {
  // Direction along the channel: the mean offset of the wet columns around it.
  let sx = 0;
  let sz = 0;
  for (let oz = -10; oz <= 10; oz += 1) {
    for (let ox = -10; ox <= 10; ox += 1) {
      if (sampleTerrain(seed, river.x + ox, river.z + oz).river < 0.5) continue;
      sx += ox;
      sz += oz;
    }
  }
  const length = Math.hypot(sx, sz) || 1;
  river.alongX = sx / length;
  river.alongZ = sz / length;
}

// Cliff: the biggest face that looks back toward the valley, so the camera can
// stand on the low ground outside it instead of inside the massif.
let cliff = null;
let bestStep = 0;
for (let dz = -150; dz <= 150; dz += 1) {
  for (let dx = -150; dx <= 150; dx += 1) {
    const x = cx + dx;
    const z = cz + dz;
    const h = height(x, z);
    const sx = Math.sign(cx - x);
    const sz = Math.sign(cz - z);
    const step = Math.max(h - height(x + sx, z), h - height(x, z + sz));
    if (step > bestStep) {
      bestStep = step;
      const lowX = height(x + sx, z) < height(x, z + sz) ? x + sx : x;
      const lowZ = lowX === x ? z + sz : z;
      cliff = { x, z, y: h, step, lowX, lowZ, lowY: height(lowX, lowZ) };
    }
  }
}

const spots = { seed, spawn, river, cliff, bestStep };
writeFileSync(out, `${JSON.stringify(spots, null, 2)}\n`);
console.log(`wrote ${out}`);
console.log(`river ${river ? `${river.x},${river.z} wet ${river.wet}` : 'none'}`);
console.log(`cliff ${cliff ? `${cliff.x},${cliff.z} step ${cliff.step} base ${cliff.lowX},${cliff.lowZ}` : 'none'}`);
