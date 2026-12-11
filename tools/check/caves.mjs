/**
 * Cave checker. No browser: it bundles the real chunk generator and counts
 * carved blocks, surface mouths and gate violations on four seeds.
 *
 * Run: node tools/check/caves.mjs
 *
 * gate violations: a carved block above (spawn floor - 4) within 60 blocks of
 * spawn, or a carved block in a river channel.
 */

import { build } from 'esbuild';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const bundlePath = '/tmp/vf-cave.mjs';

await build({
  entryPoints: [resolve(here, 'world-entry.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outfile: bundlePath,
  logLevel: 'warning',
});

const { generateChunk, findSpawn, sampleTerrain, chunkIndex, BlockIds } = await import(
  `${bundlePath}?t=${Date.now()}`
);

let failed = false;

for (const seed of [36657, 1, 2, 3]) {
  const spawn = findSpawn(seed);
  const cx = Math.floor(spawn.x);
  const cz = Math.floor(spawn.z);
  let carved = 0;
  let mouths = 0;
  let bad = 0;

  for (let z = cz - 96; z <= cz + 96; z += 16) {
    for (let x = cx - 96; x <= cx + 96; x += 16) {
      const chunkCX = Math.floor(x / 16);
      const chunkCZ = Math.floor(z / 16);
      const chunk = generateChunk(seed, chunkCX, 0, chunkCZ);
      const ox = chunkCX * 16;
      const oz = chunkCZ * 16;
      for (let lz = 0; lz < 16; lz += 2) {
        for (let lx = 0; lx < 16; lx += 2) {
          const wx = ox + lx;
          const wz = oz + lz;
          const height = sampleTerrain(seed, wx, wz).height;
          let openTop = false;
          for (let y = 4; y < height - 2; y += 1) {
            if ((chunk.blocks[chunkIndex(lx, y, lz)] ?? 0) !== BlockIds.air) continue;
            carved += 1;
            if (y >= height - 4) openTop = true;
            const dx = wx - spawn.x;
            const dz = wz - spawn.z;
            if (dx * dx + dz * dz < 3600 && y > Math.floor(spawn.y) - 4) bad += 1;
            if (sampleTerrain(seed, wx, wz).river > 0.25) bad += 1;
          }
          if (openTop) mouths += 1;
        }
      }
    }
  }

  if (bad > 0) failed = true;
  console.log(`seed ${seed}: carved ${carved} | mouths ${mouths} | gate violations ${bad}`);
}

process.exit(failed ? 1 : 0);
