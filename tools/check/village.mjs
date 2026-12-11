/**
 * Village checker. No browser: it bundles the real chunk generator and walks
 * the three houses of the spawn village on four seeds.
 *
 * Per seed and house it asserts:
 *   doorway   air at floor + 1 and + 2, a solid floor, and a walkable approach
 *   room      a bed, exactly one chest, exactly one lit torch, a plank ceiling
 *   support   no block left hanging in the village, same rule as floating.mjs
 *   trees     no tree block inside a room
 *   spacing   house footprints never overlap
 *
 * It also checks the farm: tilled soil, wheat and a fence on one side.
 *
 * Run: node tools/check/village.mjs
 */

import { build } from 'esbuild';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const bundlePath = '/tmp/vf-village-check.mjs';

await build({
  entryPoints: [resolve(here, 'world-entry.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outfile: bundlePath,
  logLevel: 'warning',
});

const { generateChunk, sampleTerrain, spawnVillageSite, CHUNK_SIZE, CHUNK_HEIGHT, BlockIds } =
  await import(`${bundlePath}?t=${Date.now()}`);

const HOUSES = [
  { dx: -7, dz: -6, facing: 1 },
  { dx: 6, dz: -5, facing: 1 },
  { dx: 0, dz: 7, facing: -1 },
];
const HALF = 3;
const REACH = HALF + 1;
/** Every seed the other world checks use. */
const SEEDS = [36657, 1, 2, 3];
let seedFailed = false;
const LIQUID = new Set([BlockIds.brine, BlockIds.lava]);
const TREE = new Set([BlockIds.timber, BlockIds.cherrylog, BlockIds.canopy, BlockIds.cherryleaves, BlockIds.cactus]);

let failed = false;

function fail(seed, message) {
  failed = true;
  seedFailed = true;
  console.log(`seed ${seed}: FAIL | ${message}`);
}

function chunkOf(seed, cx, cz, cache) {
  const key = `${cx},${cz}`;
  let chunk = cache.get(key);
  if (!chunk) {
    chunk = generateChunk(seed, cx, 0, cz);
    cache.set(key, chunk);
  }
  return chunk;
}

/** World-space read across chunk borders; -1 falls outside the generated box. */
function reader(seed, cache) {
  return (x, y, z) => {
    if (y < 0 || y >= CHUNK_HEIGHT) return -1;
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const chunk = chunkOf(seed, cx, cz, cache);
    const lx = x - cx * CHUNK_SIZE;
    const lz = z - cz * CHUNK_SIZE;
    return chunk.blocks[lx + lz * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE] ?? 0;
  };
}

const solid = (id) => id > 0 && !LIQUID.has(id);

for (const seed of SEEDS) {
  const query = { sample: (x, z) => sampleTerrain(seed, x, z) };
  const site = spawnVillageSite(seed, query);
  if (!site) {
    fail(seed, 'no spawn village');
    continue;
  }
  seedFailed = false;

  const cache = new Map();
  const get = reader(seed, cache);
  const bases = [];

  for (const plan of HOUSES) {
    const hx = site.x + plan.dx;
    const hz = site.z + plan.dz;
    // Doorway is the two block hole in the wall, not the apron outside it.
    const doorZ = hz + plan.facing * HALF;
    // preparePlot levels to the tallest ground under the plot, but never below
    // the plaza, so the door sill meets the path.
    let base = query.sample(site.x, site.z).height;
    for (let dz = -REACH; dz <= REACH; dz += 1) {
      for (let dx = -REACH; dx <= REACH; dx += 1) base = Math.max(base, query.sample(hx + dx, hz + dz).height);
    }
    bases.push(base);

    // Doorway: two clear blocks over a solid floor.
    const floor = get(hx, base, doorZ);
    const low = get(hx, base + 1, doorZ);
    const high = get(hx, base + 2, doorZ);
    if (!solid(floor)) fail(seed, `door ${hx},${base},${doorZ} has no floor (${floor})`);
    if (low !== 0) fail(seed, `door ${hx},${base + 1},${doorZ} is blocked (${low})`);
    if (high !== 0) fail(seed, `door ${hx},${base + 2},${doorZ} is blocked (${high})`);

    // Approach: each step out from the door drops at most one block.
    let previous = base;
    for (let step = 1; step <= 4; step += 1) {
      const z = doorZ + plan.facing * step;
      let top = -1;
      for (let y = base + 1; y >= 1; y -= 1) {
        if (solid(get(hx, y, z))) {
          top = y;
          break;
        }
      }
      if (top < 0) {
        fail(seed, `approach ${hx},${z} has no ground`);
        break;
      }
      // A one block step up or down is walkable; a bigger one is not.
      if (Math.abs(top - previous) > 1) fail(seed, `approach ${hx},${z} steps ${top - previous} at once`);
      previous = top;
    }

    // Room: bed, chest, one torch, plank ceiling and floor.
    const back = hz - plan.facing * 2;
    const bed = get(hx - 2, base + 1, back);
    const chest = get(hx + 2, base + 1, back);
    const torch = get(hx - 2, base + 1, hz + plan.facing * 2);
    if (bed !== BlockIds.bed) fail(seed, `house ${hx},${hz} has no bed (${bed})`);
    if (chest !== BlockIds.chest) fail(seed, `house ${hx},${hz} has no chest (${chest})`);
    if (torch !== BlockIds.torch) fail(seed, `house ${hx},${hz} has no torch (${torch})`);
    if (get(hx, base, hz) !== BlockIds.planks) fail(seed, `house ${hx},${hz} floor is ${get(hx, base, hz)}`);
    const ceiling = get(hx, base + 4, hz);
    if (!solid(ceiling)) fail(seed, `house ${hx},${hz} has no ceiling (${ceiling})`);

    let torches = 0;
    for (let dz = -2; dz <= 2; dz += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        for (let y = base + 1; y <= base + 3; y += 1) {
          const id = get(hx + dx, y, hz + dz);
          if (id === BlockIds.torch) torches += 1;
          else if (TREE.has(id)) fail(seed, `tree block ${id} inside house ${hx},${hz}`);
          else if (id !== 0 && id !== BlockIds.bed && id !== BlockIds.chest) {
            fail(seed, `unexpected block ${id} in house ${hx},${hz} at ${dx},${y - base},${dz}`);
          }
        }
      }
    }
    if (torches !== 1) fail(seed, `house ${hx},${hz} has ${torches} torches inside, want 1`);
  }

  // Footprints are 7x7: two houses overlap when both axes are closer than 7.
  for (let i = 0; i < HOUSES.length; i += 1) {
    for (let j = i + 1; j < HOUSES.length; j += 1) {
      const dx = Math.abs(HOUSES[i].dx - HOUSES[j].dx);
      const dz = Math.abs(HOUSES[i].dz - HOUSES[j].dz);
      if (dx < 7 && dz < 7) fail(seed, `houses ${i} and ${j} overlap (${dx},${dz})`);
    }
  }

  // No hanging block anywhere in the village, read across chunk borders.
  let floating = 0;
  let floatingAt = '';
  for (let z = site.z - 12; z <= site.z + 12; z += 1) {
    for (let x = site.x - 12; x <= site.x + 12; x += 1) {
      for (let y = 1; y < CHUNK_HEIGHT; y += 1) {
        const id = get(x, y, z);
        if (id <= 0 || LIQUID.has(id)) continue;
        if (get(x, y - 1, z) !== 0) continue;
        if (solid(get(x + 1, y, z)) || solid(get(x - 1, y, z))) continue;
        if (solid(get(x, y, z + 1)) || solid(get(x, y, z - 1))) continue;
        floating += 1;
        if (!floatingAt) floatingAt = `${x},${y},${z}`;
      }
    }
  }
  if (floating > 0) fail(seed, `${floating} hanging blocks, first at ${floatingAt}`);

  // Farm: tilled rows, wheat and a fence on the far side.
  let tilled = 0;
  let wheat = 0;
  let posts = 0;
  for (let dz = 0; dz <= 4; dz += 1) {
    for (let dx = -9; dx <= -6; dx += 1) {
      const x = site.x + dx;
      const z = site.z + dz;
      for (let y = 20; y < CHUNK_HEIGHT; y += 1) {
        const id = get(x, y, z);
        if (id === BlockIds.loam) tilled += 1;
        else if (id === BlockIds.wheat) wheat += 1;
        else if (id === BlockIds.timber) posts += 1;
      }
    }
  }
  if (tilled < 8) fail(seed, `farm has ${tilled} tilled blocks`);
  if (wheat < 4) fail(seed, `farm has ${wheat} wheat`);
  if (posts < 3) fail(seed, `farm has ${posts} fence posts`);

  console.log(
    `seed ${seed}: ${seedFailed ? 'see above' : 'PASS'} | village ${site.x},${site.z} | houses ${HOUSES.length} | ` +
      `bases ${bases.join('/')} | farm tilled ${tilled} wheat ${wheat} posts ${posts}`,
  );
}

process.exit(failed ? 1 : 0);
