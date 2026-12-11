/**
 * Floating block checker. No browser: it bundles the real chunk generator and
 * scans the chunk at the spawn of four seeds.
 *
 * Run: node tools/check/floating.mjs
 *
 * A block is unsupported when it is not air, liquid or a plant, the block below
 * is air, and none of its four sides holds a solid block. Trees, structures and
 * cave ceilings keep a side neighbour, so they pass.
 */

import { build } from 'esbuild';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const bundlePath = '/tmp/vf-floating-check.mjs';

await build({
  entryPoints: [resolve(here, 'world-entry.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outfile: bundlePath,
  logLevel: 'warning',
});

const { generateChunk, findSpawn, CHUNK_SIZE, CHUNK_HEIGHT, chunkIndex, BlockIds } = await import(
  `${bundlePath}?t=${Date.now()}`
);

const LIQUID = new Set([BlockIds.brine, BlockIds.lava]);
const PLANT = new Set([BlockIds.wildflowers]);
const solid = (id) => id > 0 && !LIQUID.has(id);
let failed = false;

for (const seed of [36657, 1, 2, 3]) {
  const spawn = findSpawn(seed);
  const cx = Math.floor(spawn.x / CHUNK_SIZE);
  const cz = Math.floor(spawn.z / CHUNK_SIZE);
  const chunk = generateChunk(seed, cx, 0, cz);
  // Read the whole chunk, but scan only the inner ring: a block on the outer
  // ring may be held up by the neighbour chunk, which is not generated here.
  const get = (x, y, z) =>
    x < 0 || x >= CHUNK_SIZE || z < 0 || z >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT
      ? -1
      : chunk.blocks[chunkIndex(x, y, z)] ?? 0;

  let bad = 0;
  const sample = [];
  for (let y = 1; y < CHUNK_HEIGHT; y += 1) {
    for (let z = 1; z <= CHUNK_SIZE - 2; z += 1) {
      for (let x = 1; x <= CHUNK_SIZE - 2; x += 1) {
        const id = get(x, y, z);
        if (id <= 0 || LIQUID.has(id) || PLANT.has(id)) continue;
        if (get(x, y - 1, z) !== 0) continue;
        if (solid(get(x + 1, y, z)) || solid(get(x - 1, y, z))) continue;
        if (solid(get(x, y, z + 1)) || solid(get(x, y, z - 1))) continue;
        bad += 1;
        if (sample.length < 3) sample.push(`${cx * CHUNK_SIZE + x},${y},${cz * CHUNK_SIZE + z}`);
      }
    }
  }
  if (bad > 0) failed = true;
  console.log(
    `seed ${seed}: ${bad === 0 ? 'PASS' : 'FAIL'} | unsupported ${bad}` +
      `${bad > 0 ? ` | ${sample.join(' ')}` : ''}`,
  );
}

process.exit(failed ? 1 : 0);
