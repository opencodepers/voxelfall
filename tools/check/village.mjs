/**
 * Village checker, no browser. Bundles the real generator, the house plans and
 * the chimney scan, then walks the three houses on four seeds: doorway and
 * lane, two framed windows and the flower box, the bed set, rug, chest, two
 * torches, chain and light, a stone chimney cleared to the ridge with a smoke
 * top, a closed fence with one gate, no hanging block, the farm, and three
 * different blankets. Run: node tools/check/village.mjs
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

const {
  generateChunk,
  sampleTerrain,
  spawnVillageSite,
  VILLAGE_HOUSES,
  BlockIds,
  CHIMNEY_BLOCK,
  findChimneyTops,
  ridgeHeight,
  CHUNK_SIZE,
  CHUNK_HEIGHT,
} = await import(`${bundlePath}?t=${Date.now()}`);

const PLOT_PAD = 2;
const WALL_HEIGHT = 3;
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

/** Footprint of a plan, relative to its centre; door in the middle of X. */
function extents(plan) {
  const minX = -(plan.width >> 1);
  const maxZRel = -(plan.depth >> 1) + plan.depth - 1;
  return {
    minX,
    maxX: minX + plan.width - 1,
    minZ: -(plan.depth >> 1),
    maxZ: maxZRel,
    front: plan.facing > 0 ? maxZRel : -(plan.depth >> 1),
  };
}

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
    const back = -ext.front;
    const doorZ = hz + ext.front;
    const label = `house ${hx},${hz}`;

    let base = plazaY;
    for (let dz = ext.minZ - PLOT_PAD; dz <= ext.maxZ + PLOT_PAD; dz += 1) {
      for (let dx = ext.minX - PLOT_PAD; dx <= ext.maxX + PLOT_PAD; dx += 1) {
        base = Math.max(base, query.sample(hx + dx, hz + dz).height);
      }
    }
    bases.push(base);
    rects.push({ minX: hx + ext.minX, maxX: hx + ext.maxX, minZ: hz + ext.minZ, maxZ: hz + ext.maxZ, label });

    if (!solid(get(hx, base, doorZ))) fail(seed, `door ${hx},${base},${doorZ} has no floor`);
    if (get(hx, base + 1, doorZ) !== 0) fail(seed, `${label} door low block is ${get(hx, base + 1, doorZ)}`);
    if (get(hx, base + 2, doorZ) !== 0) fail(seed, `${label} door high block is ${get(hx, base + 2, doorZ)}`);

    for (let step = 1; step <= PLOT_PAD; step += 1) {
      const z = doorZ + plan.facing * step;
      if (get(hx, base + 1, z) !== 0) fail(seed, `${label} approach ${z} is blocked at ${base + 1}`);
    }
    let previous = base;
    let walked = 0;
    for (let step = 1; step <= 4; step += 1) {
      const z = doorZ + plan.facing * (PLOT_PAD + step);
      let top = -1;
      for (let y = previous + 2; y >= 1; y -= 1) {
        if (solid(get(hx, y, z))) {
          top = y;
          break;
        }
      }
      if (top < 0) break;
      if (top < previous - 1) fail(seed, `${label} lane drops ${previous - top} blocks at ${z}`);
      if (get(hx, top + 1, z) !== 0) fail(seed, `${label} lane blocked at ${hx},${z}`);
      previous = top;
      walked += 1;
    }
    if (walked < 2) fail(seed, `${label} has no lane beyond the gate`);

    let glass = 0;
    for (let dx = ext.minX; dx <= ext.maxX; dx += 1) {
      if (get(hx + dx, base + 2, doorZ) !== BlockIds.glass) continue;
      glass += 1;
      if (get(hx + dx, base + 1, doorZ) !== BlockIds.timber) fail(seed, `${label} window ${dx} has no sill`);
      if (get(hx + dx, base + 3, doorZ) !== BlockIds.timber) fail(seed, `${label} window ${dx} has no lintel`);
    }
    if (glass !== 2) fail(seed, `${label} has ${glass} glass windows, want 2`);
    const boxZ = doorZ + plan.facing;
    const box = get(hx - 2, base + 1, boxZ) === BlockIds.planks && get(hx - 2, base + 2, boxZ) === BlockIds.wildflowers;
    if (!box) fail(seed, `${label} window box is missing at ${hx - 2},${boxZ}`);

    let pillows = 0;
    let blankets = 0;
    let rug = 0;
    let torches = 0;
    let chains = 0;
    let lights = 0;
    let beds = 0;
    let chests = 0;
    for (let dz = ext.minZ + 1; dz <= ext.maxZ - 1; dz += 1) {
      for (let dx = ext.minX + 1; dx <= ext.maxX - 1; dx += 1) {
        for (let y = base + 1; y <= base + 3; y += 1) {
          const id = get(hx + dx, y, hz + dz);
          if (!ROOM_OK.has(id) && !TREE.has(id)) fail(seed, `unexpected block ${id} in ${label} at ${dx},${y - base},${dz}`);
          const nearBed = (side) => get(hx + dx, y, hz + dz + side) === BlockIds.bed;
          if (id === BlockIds.bed) beds += 1;
          else if (id === BlockIds.pillow) {
            pillows += 1;
            if (!nearBed(plan.facing)) fail(seed, `${label} pillow at ${dx},${dz} has no mattress beside it`);
          } else if (id === BlockIds.blanketRose || id === BlockIds.blanketSage || id === BlockIds.blanketAmber) {
            blankets += 1;
            if (id !== plan.blanket) fail(seed, `${label} blanket ${id} is not the planned ${plan.blanket}`);
            if (!nearBed(-plan.facing)) fail(seed, `${label} blanket at ${dx},${dz} has no mattress beside it`);
          } else if (id === BlockIds.chest) chests += 1;
          else if (id === BlockIds.torch) torches += 1;
          else if (id === BlockIds.chain) chains += 1;
          else if (id === BlockIds.glowshard) lights += 1;
          else if (TREE.has(id)) fail(seed, `tree block ${id} inside ${label}`);
        }
      }
    }
    for (let dz = ext.minZ + 1; dz <= ext.maxZ - 1; dz += 1) {
      for (let dx = ext.minX + 1; dx <= ext.maxX - 1; dx += 1) {
        if (get(hx + dx, base, hz + dz) === BlockIds.rug) rug += 1;
      }
    }
    if (beds !== 2) fail(seed, `${label} has ${beds} bed blocks, want 2`);
    if (pillows !== 2) fail(seed, `${label} has ${pillows} pillows, want 2`);
    if (blankets !== 2) fail(seed, `${label} has ${blankets} blankets, want 2`);
    if (rug !== 2) fail(seed, `${label} has ${rug} rugs, want 2`);
    if (torches < 2) fail(seed, `${label} has ${torches} torches inside, want 2`);
    if (chests !== 1) fail(seed, `${label} has ${chests} chests, want 1`);
    if (chains !== 1) fail(seed, `${label} has ${chains} chains, want 1`);
    if (lights !== 1) fail(seed, `${label} has ${lights} hanging lights, want 1`);
    if (get(hx, base, hz) !== BlockIds.planks) fail(seed, `${label} floor is ${get(hx, base, hz)}`);
    if (!solid(get(hx, base + WALL_HEIGHT + 1, hz))) fail(seed, `${label} has no ceiling`);

    const cx = hx + plan.chimneyDx;
    const cz = hz + plan.chimneyDz;
    const ridge = ridgeHeight(plan, base);
    let topY = -1;
    for (let y = base + WALL_HEIGHT + 10; y >= base + WALL_HEIGHT + 1; y -= 1) {
      if (get(cx, y, cz) === CHIMNEY_BLOCK) topY = y;
    }
    if (topY < 0) fail(seed, `${label} has no chimney top at ${cx},${cz}`);
    else {
      if (topY <= ridge) fail(seed, `${label} chimney top ${topY} is not above the ridge ${ridge}`);
      for (let y = base + WALL_HEIGHT + 1; y < topY; y += 1) {
        if (get(cx, y, cz) !== BlockIds.stone) fail(seed, `${label} chimney gap at y ${y} (${get(cx, y, cz)})`);
      }
      const tops = findChimneyTops((x, y, z) => get(x, y, z), hx, base + WALL_HEIGHT + 4, hz, 6);
      if (!tops.some((t) => t.x === cx && t.y === topY + 1 && t.z === cz)) {
        fail(seed, `${label} smoke emitter misses the chimney top ${cx},${topY + 1},${cz}`);
      }
    }

    const gateZ = doorZ + plan.facing * PLOT_PAD;
    let posts = 0;
    for (let dz = ext.minZ - PLOT_PAD; dz <= ext.maxZ + PLOT_PAD; dz += 1) {
      for (let dx = ext.minX - PLOT_PAD; dx <= ext.maxX + PLOT_PAD; dx += 1) {
        const edge = dx === ext.minX - PLOT_PAD || dx === ext.maxX + PLOT_PAD || dz === ext.minZ - PLOT_PAD || dz === ext.maxZ + PLOT_PAD;
        if (!edge) continue;
        const id = get(hx + dx, base + 1, hz + dz);
        const gate = hz + dz === gateZ && Math.abs(dx) <= 1;
        if (gate) {
          if (id !== 0) fail(seed, `${label} gate at ${dx},${dz} is blocked (${id})`);
          if (get(hx + dx, base + 2, hz + dz) !== 0) fail(seed, `${label} gate header at ${dx},${dz} is blocked`);
          continue;
        }
        if (id !== BlockIds.timber) fail(seed, `${label} fence gap at ${hx + dx},${base + 1},${hz + dz} (${id})`);
        else posts += 1;
      }
    }
    if (posts < 20) fail(seed, `${label} fence has only ${posts} posts`);

    for (let dz = ext.minZ - PLOT_PAD; dz <= ext.maxZ + PLOT_PAD; dz += 1) {
      for (let dx = ext.minX - PLOT_PAD; dx <= ext.maxX + PLOT_PAD; dx += 1) {
        for (let y = base + 1; y <= base + 14; y += 1) {
          const id = get(hx + dx, y, hz + dz);
          if (id <= 0 || LIQUID.has(id)) continue;
          if (get(hx + dx, y - 1, hz + dz) !== 0) continue;
          if (solid(get(hx + dx + 1, y, hz + dz)) || solid(get(hx + dx - 1, y, hz + dz))) continue;
          if (solid(get(hx + dx, y, hz + dz + 1)) || solid(get(hx + dx, y, hz + dz - 1))) continue;
          fail(seed, `${label} hangs a block at ${dx},${y - base},${dz}`);
        }
      }
    }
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
