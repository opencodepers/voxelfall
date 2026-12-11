/**
 * Chunk generation benchmark. No browser: it bundles the real generator with
 * esbuild and times 100 chunks around the spawn of one seed.
 *
 * Run: node tools/check/gen-bench.mjs [seed] [count]
 *
 * Prints the mean, median and worst time per chunk, the same split by stage,
 * and the ten slowest column coordinates.
 */

import { build } from 'esbuild';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const bundlePath = '/tmp/vf-gen-bench.mjs';

await build({
  entryPoints: [resolve(here, 'world-entry.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outfile: bundlePath,
  logLevel: 'warning',
});

const { generateChunk, findSpawn, CHUNK_SIZE, chunkStages, slowColumns, setBenchChunks } = await import(
  `${bundlePath}?t=${Date.now()}`
);

const seed = Number(process.argv[2] ?? 36657);
const count = Number(process.argv[3] ?? 100);

const spawn = findSpawn(seed);
const startCX = Math.floor(spawn.x / CHUNK_SIZE);
const startCZ = Math.floor(spawn.z / CHUNK_SIZE);
const side = Math.ceil(Math.sqrt(count));

// One warm-up chunk so the first call does not carry the whole first-run cost.
generateChunk(seed, startCX, startCZ, 0);

setBenchChunks(true);
const times = [];
const made = [];
const began = performance.now();
for (let i = 0; i < count; i += 1) {
  const cx = startCX + (i % side) - Math.floor(side / 2);
  const cz = startCZ + Math.floor(i / side) - Math.floor(side / 2);
  const t0 = performance.now();
  made.push(generateChunk(seed, cx, cz, 0));
  times.push(performance.now() - t0);
}
const total = performance.now() - began;

const sorted = [...times].sort((a, b) => a - b);
const mean = times.reduce((a, b) => a + b, 0) / times.length;
const median = sorted[Math.floor(sorted.length / 2)];
const worst = sorted[sorted.length - 1];
const stageSum = Object.values(chunkStages).reduce((a, b) => a + b, 0);

console.log(`seed ${seed} | chunks ${count} | total ${total.toFixed(0)} ms`);
console.log(`per chunk ms: mean ${mean.toFixed(1)} | median ${median.toFixed(1)} | worst ${worst.toFixed(1)}`);
for (const [name, ms] of Object.entries(chunkStages)) {
  console.log(`  ${name.padEnd(11)} ${(ms / count).toFixed(1)} ms/chunk  (${((ms / stageSum) * 100).toFixed(1)}%)`);
}
console.log(`  ${'unaccounted'.padEnd(11)} ${((total - stageSum) / count).toFixed(1)} ms/chunk`);
console.log('slowest columns:');
for (const column of slowColumns) {
  console.log(`  ${column.x},${column.z}  ${column.ms.toFixed(2)} ms`);
}

// Keep the array alive so engines do not drop the work as dead code.
console.log(`blocks ${made.length * CHUNK_SIZE * CHUNK_SIZE}`);
