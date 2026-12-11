/**
 * Water checker. No browser: it bundles the real chunk generator with esbuild
 * and looks for water that would leak or dry up.
 *
 * Run: node tools/check/water.mjs
 *
 * Checks per seed, over a square around the spawn:
 *   buried   water under ground: a column whose surface is above the sea but
 *            still holds a water block
 *   dry      a river or lake column below the sea with no water at the surface
 *   leak     a water block with air directly under it, so it would drain
 */

import { build } from 'esbuild';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const bundlePath = '/tmp/vf-water-check.mjs';

await build({
  entryPoints: [resolve(here, 'world-entry.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outfile: bundlePath,
  logLevel: 'warning',
});

const { generateChunk, findSpawn, sampleTerrain, CHUNK_SIZE, CHUNK_HEIGHT, chunkIndex, BlockIds } =
  await import(`${bundlePath}?t=${Date.now()}`);

const SEEDS = [36657, 1, 2, 3];
const RADIUS = 80;
const SEA = 26;

const key = (x, y, z) => `${x},${y},${z}`;

function buildWorld(seed) {
  const spawn = findSpawn(seed);
  const cx = Math.floor(spawn.x);
  const cz = Math.floor(spawn.z);
  const startCX = Math.floor((cx - RADIUS) / CHUNK_SIZE);
  const endCX = Math.floor((cx + RADIUS) / CHUNK_SIZE);
  const startCZ = Math.floor((cz - RADIUS) / CHUNK_SIZE);
  const endCZ = Math.floor((cz + RADIUS) / CHUNK_SIZE);
  const world = new Map();
  for (let z = startCZ; z <= endCZ; z += 1) {
    for (let x = startCX; x <= endCX; x += 1) {
      const chunk = generateChunk(seed, x, 0, z);
      const ox = x * CHUNK_SIZE;
      const oz = z * CHUNK_SIZE;
      for (let y = 0; y < CHUNK_HEIGHT; y += 1) {
        for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
          for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
            const id = chunk.blocks[chunkIndex(lx, y, lz)] ?? 0;
            if (id !== 0) world.set(key(ox + lx, y, oz + lz), id);
          }
        }
      }
    }
  }
  return { spawn, world };
}

let failed = false;

for (const seed of SEEDS) {
  const { spawn, world } = buildWorld(seed);
  const cx = Math.floor(spawn.x);
  const cz = Math.floor(spawn.z);
  const get = (x, y, z) => world.get(key(x, y, z)) ?? 0;

  const buried = [];
  const dry = [];
  const leak = [];

  for (const [entry, id] of world) {
    if (id !== BlockIds.brine) continue;
    const [x, y, z] = entry.split(',').map(Number);
    if (Math.abs(x - cx) > RADIUS || Math.abs(z - cz) > RADIUS) continue;
    if (get(x, y - 1, z) === BlockIds.air) leak.push({ x, y, z });
    const surface = sampleTerrain(seed, x, z).height;
    if (surface > SEA) buried.push({ x, y, z });
  }

  for (let dz = -RADIUS; dz <= RADIUS; dz += 1) {
    for (let dx = -RADIUS; dx <= RADIUS; dx += 1) {
      const x = cx + dx;
      const z = cz + dz;
      const sample = sampleTerrain(seed, x, z);
      const wet = sample.river > 0.6 || sample.biome === 'ocean';
      if (!wet) continue;
      if (sample.height >= SEA) continue;
      // A bridge pier or deck fills the water column, so only a column that is
      // open air at the surface can be a dry hole.
      if (get(x, SEA, z) !== BlockIds.air) continue;
      let wetHere = false;
      for (let y = sample.height + 1; y <= SEA && !wetHere; y += 1) {
        if (get(x, y, z) === BlockIds.brine) wetHere = true;
      }
      if (!wetHere) dry.push({ x, y: SEA, z });
    }
  }

  const ok = buried.length === 0 && dry.length === 0 && leak.length === 0;
  if (!ok) failed = true;
  console.log(
    `seed ${seed}: ${ok ? 'PASS' : 'FAIL'} | buried water ${buried.length} | ` +
      `dry channel ${dry.length} | leak ${leak.length}`,
  );
  for (const [name, list] of [
    ['buried', buried],
    ['dry', dry],
    ['leak', leak],
  ]) {
    if (list.length > 0) console.log(`  ${name}: ${JSON.stringify(list.slice(0, 3))}`);
  }
}

process.exit(failed ? 1 : 0);
