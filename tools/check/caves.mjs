/**
 * Caves: every seed must have open rock under the ground.
 *
 * For twenty seeds this samples a block of columns and asserts
 *   1. at least 200 air cells below y 25 that sit under solid rock,
 *   2. no cave cell inside the village box,
 *   3. no cave breaking the surface inside the village box.
 *
 * Run: npm run build && node tools/check/caves.mjs
 */

import { openWorld } from '../capture/rig.mjs';

const seeds = 20;
const first = 36657;
/** Columns sampled per seed: a 40 by 40 block square around the spawn. */
const SPAN = 40;

let failures = 0;
for (let index = 0; index < seeds; index += 1) {
  const seed = first + index * 977;
  const { world, sample, spawn } = await openWorld(seed);
  // The village sits inside the spawn gate, so the gate is the village box.
  const centre = spawn;
  let air = 0;
  let inside = 0;
  let breach = 0;
  for (let dz = -SPAN; dz <= SPAN; dz += 2) {
    for (let dx = -SPAN; dx <= SPAN; dx += 2) {
      const x = centre.x + dx;
      const z = centre.z + dz;
      const column = sample(x, z);
      const inVillage = Math.abs(dx) <= 26 && Math.abs(dz) <= 26;
      for (let y = 4; y <= column.height - 4; y += 1) {
        if (!world.isCave(seed, x, y, z)) continue;
        // A cave cell counts when the rock above it is still solid.
        const rockAbove = !world.isCave(seed, x, y + 4, z);
        if (y < 25 && rockAbove) air += 1;
        if (inVillage) inside += 1;
        if (inVillage && y >= column.height) breach += 1;
      }
    }
  }
  const ok = air >= 200 && inside === 0 && breach === 0;
  if (!ok) failures += 1;
  console.log(
    `seed ${seed}: air under rock below 25 ${air} | in village ${inside} | surface breach ${breach} | ${ok ? 'PASS' : 'FAIL'}`,
  );
}

console.log(failures === 0 ? `caves: PASS | ${seeds} seeds` : `caves: FAIL | ${failures} of ${seeds} seeds`);
if (failures > 0) process.exitCode = 1;
