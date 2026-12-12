/**
 * Chunk mesh benchmark. No browser: it bundles the real mesher with esbuild and
 * times the light pass and the mesh of one column, then ten columns.
 *
 * Run: node tools/check/mesh-bench.mjs [seed] [count]
 *
 * It prints the light time, the mesh time, the worst column, and a hash of the
 * mesh buffers, so an optimisation can prove its output is unchanged.
 */

import { build } from 'esbuild';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const bundlePath = '/tmp/vf-mesh-bench.mjs';

await build({
  entryPoints: [resolve(here, 'mesh-entry.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outfile: bundlePath,
  logLevel: 'warning',
});

const { meshChunk, computeChunkLight, generateChunk, findSpawn, createDefaultRegistry, CHUNK_SIZE } =
  await import(`${bundlePath}?t=${Date.now()}`);

const seed = Number(process.argv[2] ?? 36657);
const count = Number(process.argv[3] ?? 10);
const registry = createDefaultRegistry();
const spawn = findSpawn(seed);
const startCX = Math.floor(spawn.x / CHUNK_SIZE);
const startCZ = Math.floor(spawn.z / CHUNK_SIZE);

/** Columns around the spawn with their eight neighbours, like the pool sends. */
function columnAt(cx, cz) {
  const make = (x, z) => generateChunk(seed, x, 0, z);
  const chunk = make(cx, cz);
  const neighbours = {
    east: make(cx + 1, cz),
    west: make(cx - 1, cz),
    north: make(cx, cz - 1),
    south: make(cx, cz + 1),
    northEast: make(cx + 1, cz - 1),
    northWest: make(cx - 1, cz - 1),
    southEast: make(cx + 1, cz + 1),
    southWest: make(cx - 1, cz + 1),
  };
  return { chunk, neighbours };
}

/** FNV-1a over every buffer of a mesh, so a change shows as a new hash. */
function hashMesh(mesh) {
  let hash = 2166136261;
  const parts = [mesh.positions, mesh.normals, mesh.uvs, mesh.ao, mesh.light, mesh.skyLight, mesh.blockLight, mesh.sway, mesh.tiles, mesh.layers, mesh.indices];
  for (const part of parts) {
    if (!part) continue;
    for (let i = 0; i < part.length; i += 1) {
      hash ^= Math.round(part[i] * 1000) | 0;
      hash = Math.imul(hash, 16777619);
    }
  }
  return (hash >>> 0).toString(16);
}

const columns = [];
for (let i = 0; i < count; i += 1) {
  const cx = startCX + (i % 3) - 1;
  const cz = startCZ + Math.floor(i / 3) - 1;
  columns.push(columnAt(cx, cz));
}

// One warm-up mesh so the first call does not carry the whole first-run cost.
{
  const { chunk, neighbours } = columns[0];
  computeChunkLight(chunk, registry, neighbours);
  meshChunk(chunk, registry, neighbours, seed);
}

const lightTimes = [];
const meshTimes = [];
let hash = 2166136261;
for (const { chunk, neighbours } of columns) {
  const l0 = performance.now();
  computeChunkLight(chunk, registry, neighbours);
  lightTimes.push(performance.now() - l0);
  const m0 = performance.now();
  const mesh = meshChunk(chunk, registry, neighbours, seed);
  meshTimes.push(performance.now() - m0);
  hash ^= Number.parseInt(hashMesh(mesh), 16);
  hash = Math.imul(hash, 16777619) >>> 0;
}

const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const worstIndex = meshTimes.indexOf(Math.max(...meshTimes));
console.log(`seed ${seed} | columns ${count}`);
console.log(`light ms: mean ${mean(lightTimes).toFixed(1)} | worst ${Math.max(...lightTimes).toFixed(1)}`);
console.log(`mesh ms: mean ${mean(meshTimes).toFixed(1)} | worst ${Math.max(...meshTimes).toFixed(1)}`);
console.log(`per column ms: ${meshTimes.map((ms) => ms.toFixed(0)).join(', ')}`);
console.log(`worst column ${columns[worstIndex].chunk.cx},${columns[worstIndex].chunk.cz} ${meshTimes[worstIndex].toFixed(1)} ms`);
console.log(`mesh hash ${(hash >>> 0).toString(16)}`);
