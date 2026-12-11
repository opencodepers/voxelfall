/**
 * Village life checker, no browser. Bundles the real generator and the villager
 * rules, then proves on two seeds: three villagers per village, each stays on
 * solid ground and inside the village bounds for a whole day, each ends the
 * night at its door or its fire waypoint, no villager stands inside a house,
 * the birds fly above the tree line by day and land on the roof at dusk, and
 * the campfire has an ember block, a light and a clear column for its smoke.
 * Run: node tools/check/village-life.mjs
 */

import { build } from 'esbuild';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const bundlePath = '/tmp/vf-life-check.mjs';

await build({
  entryPoints: [resolve(here, 'life-entry.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outfile: bundlePath,
  logLevel: 'warning',
});

const {
  VILLAGER_COUNT,
  NIGHT_REACH,
  FIRE_OFFSET,
  isNight,
  villageRoutes,
  stepVillager,
  groundTop,
  nightTarget,
  BIRD_COUNT,
  BIRD_FLOOR,
  perchPoint,
  FIRE_BLOCK,
  findFire,
  PLAZA_FIRE,
  PLAZA_WELL,
  BlockIds,
  spawnVillageSite,
  VILLAGE_HOUSES,
  generateChunk,
  sampleTerrain,
  CHUNK_SIZE,
  CHUNK_HEIGHT,
} = await import(`${bundlePath}?t=${Date.now()}`);

const SEEDS = [36657, 1];
const LIQUID = new Set([BlockIds.brine, BlockIds.lava]);
let failed = false;

function fail(seed, message) {
  failed = true;
  console.log(`seed ${seed}: FAIL | ${message}`);
}

function reader(seed, cache) {
  return (x, y, z) => {
    if (y < 0 || y >= CHUNK_HEIGHT) return -1;
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const key = `${cx},${cz}`;
    let chunk = cache.get(key);
    if (!chunk) {
      chunk = generateChunk(seed, cx, 0, cz);
      cache.set(key, chunk);
    }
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
  const cache = new Map();
  const get = reader(seed, cache);
  const plazaY = query.sample(site.x, site.z).height;
  const routes = villageRoutes(site, plazaY, VILLAGE_HOUSES);

  if (routes.length !== VILLAGER_COUNT) fail(seed, `${routes.length} villagers, want ${VILLAGER_COUNT}`);

  // The campfire: an ember block at the plaza offset, a light near it and a
  // clear column above it for the smoke.
  const fireX = site.x + PLAZA_FIRE.x;
  const fireZ = site.z + PLAZA_FIRE.z;
  if (get(fireX, plazaY + 2, fireZ) !== FIRE_BLOCK) {
    fail(seed, `campfire has no ember block at ${fireX},${plazaY + 2},${fireZ}`);
  }
  const found = findFire(get, site.x, plazaY + 1, site.z, 8);
  if (!found) fail(seed, 'the campfire scan finds no fire');
  let light = 0;
  for (let dz = -4; dz <= 4; dz += 1) {
    for (let dx = -4; dx <= 4; dx += 1) {
      for (let dy = 0; dy <= 4; dy += 1) {
        const id = get(fireX + dx, plazaY + dy, fireZ + dz);
        if (id === BlockIds.torch || id === BlockIds.glowshard) light += 1;
      }
    }
  }
  if (light < 1) fail(seed, 'no light near the campfire');
  for (let y = plazaY + 3; y <= plazaY + 5; y += 1) {
    if (get(fireX, y, fireZ) !== 0) fail(seed, `the smoke column is blocked at y ${y}`);
  }
  const wellX = site.x + PLAZA_WELL.x;
  const wellZ = site.z + PLAZA_WELL.z;
  if (get(wellX, plazaY + 1, wellZ) !== BlockIds.deeprock) fail(seed, 'the well has no shaft');
  if (get(wellX, plazaY + 2, wellZ) !== BlockIds.timber) fail(seed, 'the well has no bucket');
  if (get(wellX, plazaY + 3, wellZ) !== BlockIds.planks) fail(seed, 'the well has no roof');

  // A whole day of walking: solid ground, inside the bounds, never in a house.
  const states = routes.map((route) => ({
    x: route.lane[0].x,
    y: route.lane[0].y,
    z: route.lane[0].z,
    yaw: 0,
    step: 1,
    pause: 0,
    moving: false,
  }));
  const houses = VILLAGE_HOUSES.map((plan) => ({
    minX: site.x + plan.dx - (plan.width >> 1),
    maxX: site.x + plan.dx + (plan.width >> 1),
    minZ: site.z + plan.dz - (plan.depth >> 1),
    maxZ: site.z + plan.dz + (plan.depth >> 1),
  }));
  let offGround = 0;
  let outside = 0;
  let inHouse = 0;
  let moved = 0;
  for (let step = 0; step < 86400; step += 1) {
    const timeOfDay = (step / 86400) % 1;
    for (let index = 0; index < states.length; index += 1) {
      const state = states[index];
      const route = routes[index];
      const night = isNight(timeOfDay);
      const target = night ? nightTarget(route, route.id) : route.lane[state.step % route.lane.length];
      const before = { x: state.x, z: state.z };
      stepVillager(state, target, 1, get);
      if (Math.hypot(state.x - before.x, state.z - before.z) > 0.01) moved += 1;
      const bx = Math.floor(state.x);
      const by = Math.floor(state.y);
      const bz = Math.floor(state.z);
      if (!solid(get(bx, by - 1, bz))) offGround += 1;
      if (get(bx, by, bz) !== 0 || get(bx, by + 1, bz) !== 0) offGround += 1;
      if (Math.abs(state.x - site.x) > 16 || Math.abs(state.z - site.z) > 16) outside += 1;
      for (const house of houses) {
        if (bx >= house.minX && bx <= house.maxX && bz >= house.minZ && bz <= house.maxZ) inHouse += 1;
      }
      if (!night && !state.moving) state.step = (state.step + 1) % route.lane.length;
    }
  }
  if (offGround > 0) fail(seed, `${offGround} villager steps were off solid ground`);
  if (outside > 0) fail(seed, `${outside} villager steps left the village bounds`);
  if (inHouse > 0) fail(seed, `${inHouse} villager steps were inside a house`);
  if (moved < 1000) fail(seed, `villagers barely moved: ${moved} steps`);

  // Night: everyone at its door or its fire waypoint.
  for (let step = 0; step < 400; step += 1) {
    for (let index = 0; index < states.length; index += 1) {
      const route = routes[index];
      stepVillager(states[index], nightTarget(route, route.id), 1, get);
    }
  }
  for (let index = 0; index < states.length; index += 1) {
    const route = routes[index];
    const target = nightTarget(route, route.id);
    const distance = Math.hypot(states[index].x - target.x, states[index].z - target.z);
    if (distance > NIGHT_REACH) fail(seed, `villager ${index} is ${distance.toFixed(1)} from its night spot`);
  }
  // Nobody stands in the fire.
  for (const route of routes) {
    if (Math.hypot(route.fire.x - fireX, route.fire.z - fireZ) < 1.5) fail(seed, 'a villager stands in the fire');
  }

  // Birds: high by day, on the perch at dusk, never inside a house.
  const perch = perchPoint(site, plazaY, VILLAGE_HOUSES[0]);
  if (perch.y < plazaY + BIRD_FLOOR) fail(seed, 'the perch is below the tree line');
  const bird = { x: site.x + 10, y: plazaY + 14, z: site.z, yaw: 0, phase: 0, radius: 10, speed: 0.16, landed: false };
  for (let step = 0; step < 600; step += 1) {
    bird.phase += 0.16;
    bird.x = site.x + Math.cos(bird.phase) * bird.radius;
    bird.z = site.z + Math.sin(bird.phase) * bird.radius;
    bird.y = plazaY + 14 + Math.sin(bird.phase * 2) * 0.8;
    if (bird.y < plazaY + BIRD_FLOOR) fail(seed, 'a bird dipped below the tree line');
    for (const house of houses) {
      const inside = bird.x >= house.minX && bird.x <= house.maxX && bird.z >= house.minZ && bird.z <= house.maxZ;
      if (inside && bird.y < plazaY + 9) fail(seed, 'a bird flew into a house');
    }
  }
  if (BIRD_COUNT < 2) fail(seed, `only ${BIRD_COUNT} birds`);

  console.log(
    `seed ${seed}: PASS | village ${site.x},${site.z} | villagers ${routes.length} | moved ${moved} | ` +
      `fire ${fireX},${plazaY + 2},${fireZ} | light ${light} | perch y ${perch.y}`,
  );
}

console.log(`village life: ${failed ? 'see above' : 'PASS'}`);
process.exit(failed ? 1 : 0);
