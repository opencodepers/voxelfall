/**
 * Village checker, no browser. Bundles the real generator, the house plans and
 * the chimney scan, then walks the three houses on four seeds: doorway and
 * lane, two framed windows and the flower box, the bed set, rug, chest, two
 * torches, chain and light, a sandstone ceiling over beams, timber posts and a
 * top beam, a timber eave and a roof overhang on every layer, a stone chimney
 * cleared to the ridge with a smoke top, a closed fence with one gate, no
 * hanging block, the farm, and three different blankets.
 *
 * The per-house rules live in village-house.mjs. Run: node tools/check/village.mjs
 */

import { build } from 'esbuild';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkHouse, extents, plotBase } from './village-house.mjs';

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

const {
  generateChunk,
  sampleTerrain,
  spawnVillageSite,
  VILLAGE_HOUSES,
  BlockIds,
  CHIMNEY_BLOCK,
  SMOKE_PER_PUFF,
  SMOKE_SIZE,
  findChimneyTops,
  ridgeHeight,
  CHUNK_SIZE,
  CHUNK_HEIGHT,
} = await import(`${bundlePath}?t=${Date.now()}`);

/** Every seed the other world checks use. */
const SEEDS = [36657, 1, 2, 3];
let seedFailed = false;
const LIQUID = new Set([BlockIds.brine, BlockIds.lava]);
const TREE = new Set([BlockIds.cherrylog, BlockIds.canopy, BlockIds.cherryleaves, BlockIds.cactus]);
const ROOM_OK = new Set([
  BlockIds.air, BlockIds.planks, BlockIds.timber, BlockIds.sandstone, BlockIds.bed,
  BlockIds.pillow, BlockIds.blanketRose, BlockIds.blanketSage, BlockIds.blanketAmber,
  BlockIds.chest, BlockIds.torch, BlockIds.chain, BlockIds.glowshard,
]);
const RULES = { BlockIds, TREE, ROOM_OK, LIQUID, ridgeHeight, findChimneyTops, CHIMNEY_BLOCK, SMOKE_SIZE, SMOKE_PER_PUFF };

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
const blanketOf = new Set();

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
  const plazaY = query.sample(site.x, site.z).height;
  const bases = [];
  const rects = [];

  for (const plan of VILLAGE_HOUSES) {
    const ext = extents(plan);
    const hx = site.x + plan.dx;
    const hz = site.z + plan.dz;
    const base = plotBase(query, hx, hz, ext, plazaY);
    bases.push(base);
    rects.push({ minX: hx + ext.minX, maxX: hx + ext.maxX, minZ: hz + ext.minZ, maxZ: hz + ext.maxZ, label: `house ${hx},${hz}` });
    checkHouse({ seed, plan, hx, hz, base, get, fail, solid, rules: RULES });
    if (!blanketOf.has(plan.blanket)) blanketOf.add(plan.blanket);
  }

  for (let i = 0; i < rects.length; i += 1) {
    for (let j = i + 1; j < rects.length; j += 1) {
      const a = rects[i];
      const b = rects[j];
      if (a.minX <= b.maxX && b.minX <= a.maxX && a.minZ <= b.maxZ && b.minZ <= a.maxZ) {
        fail(seed, `${a.label} overlaps ${b.label}`);
      }
    }
  }

  let tilled = 0;
  let wheat = 0;
  let farmPosts = 0;
  for (let dz = 0; dz <= 4; dz += 1) {
    for (let dx = -9; dx <= -6; dx += 1) {
      const x = site.x + dx;
      const z = site.z + dz;
      for (let y = 20; y < CHUNK_HEIGHT; y += 1) {
        const id = get(x, y, z);
        if (id === BlockIds.loam) tilled += 1;
        else if (id === BlockIds.wheat) wheat += 1;
        else if (id === BlockIds.timber) farmPosts += 1;
      }
    }
  }
  if (tilled < 8) fail(seed, `farm has ${tilled} tilled blocks`);
  if (wheat < 4) fail(seed, `farm has ${wheat} wheat`);
  if (farmPosts < 4) fail(seed, `farm has ${farmPosts} fence posts`);

  console.log(
    `seed ${seed}: ${seedFailed ? 'see above' : 'PASS'} | village ${site.x},${site.z} | houses ${VILLAGE_HOUSES.length} | ` +
      `bases ${bases.join('/')} | farm tilled ${tilled} wheat ${wheat} posts ${farmPosts}`,
  );
}

if (blanketOf.size !== 3) {
  failed = true;
  console.log(`blankets: only ${blanketOf.size} colours across the houses, want 3`);
}

process.exit(failed ? 1 : 0);
