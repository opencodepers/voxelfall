/**
 * Torch probe. Puts one torch on a cave wall and shoots it from two blocks, and
 * prints the atlas numbers the mesher and the shader use for the `torch` slot.
 *
 * Usage: npm run build && node tools/debug/torch-probe.mjs [out.png]
 */

import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import puppeteer from 'puppeteer';
import { launchBrowser, newWorld, openGame, sleep, startServer } from '../playthrough/harness.mjs';

const out = process.argv[2] ?? '/tmp/torch-probe.png';
const mode = process.argv[3] ?? 'plain';
const port = 4194;
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const say = (text) => console.log(`[probe] ${text}`);

// --- Check 2: the numbers the mesher and the shader use ---------------------
const bundle = '/tmp/vf-atlas-layout.mjs';
await build({
  entryPoints: [resolve(root, 'src/art/atlas-layout.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outfile: bundle,
  logLevel: 'warning',
});
const layout = await import(`${bundle}?t=${Date.now()}`);
const index = layout.tileIndex('torch');
const origin = layout.tileOrigin(index);
say(`atlas: width ${layout.ATLAS_WIDTH} height ${layout.ATLAS_HEIGHT} columns ${layout.ATLAS_COLUMNS} cell ${layout.ATLAS_CELL} pad ${layout.TILE_PADDING} tile ${layout.TILE_SIZE}`);
say(`torch: index ${index} origin (${origin.x},${origin.y}) size ${layout.TILE_SIZE}px`);
const shaderOrigin = {
  x: (index % layout.ATLAS_COLUMNS) * layout.ATLAS_CELL + layout.TILE_PADDING,
  y: Math.floor(index / layout.ATLAS_COLUMNS) * layout.ATLAS_CELL + layout.TILE_PADDING,
};
say(`shader: index ${index} origin (${shaderOrigin.x},${shaderOrigin.y}) size ${layout.TILE_SIZE}px (uAtlasTile)`);
say(
  `match: ${origin.x === shaderOrigin.x && origin.y === shaderOrigin.y ? 'YES' : 'NO'} origin, ` +
    `cell used by the shader ${layout.ATLAS_CELL} vs atlas cell ${layout.ATLAS_CELL}`,
);

// --- Shoot one torch --------------------------------------------------------
const server = await startServer(port);
const browser = await launchBrowser(puppeteer);
try {
  const page = await openGame(browser, port, 'debug=1&quality=high');
  await page.click('[data-action="play"]').catch(() => {});
  await page.waitForFunction(() => window.__vf && window.__vf.ready(), { timeout: 300000 });
  await newWorld(page, '36657').catch(() => {});
  await sleep(1200);
  await page.evaluate(() => window.__vf.setSelectionVisible?.(false));
  await page.evaluate(() => window.__vf.setTime(21.5));
  const cave = await page.evaluate(() => window.__vf.findCave());
  if (!cave) throw new Error('no cave cell');
  await page.evaluate((q) => window.__vf.teleport(q.x + 0.5, q.y, q.z + 0.5), cave);
  await page.evaluate((q) => window.__vf.settle(q.x, q.z, 2), cave);
  await sleep(900);
  const walls = [
    { x: cave.x + cave.ahead.dx, y: cave.y, z: cave.z + cave.ahead.dz },
    { x: cave.x - cave.ahead.dx, y: cave.y, z: cave.z - cave.ahead.dz },
    { x: cave.x + cave.ahead.dz, y: cave.y, z: cave.z - cave.ahead.dx },
    { x: cave.x - cave.ahead.dz, y: cave.y, z: cave.z + cave.ahead.dx },
  ];
  let lit = null;
  for (const wall of walls) {
    await page.evaluate(() => {
      window.__vf.setInventory([{ itemId: 'block:torch', count: 4 }]);
      window.__vf.select(0);
    });
    await page.evaluate((t) => window.__vf.aimAt(t.x, t.y, t.z), wall);
    await sleep(250);
    await page.evaluate(() => window.__vf.place());
    await sleep(500);
    const found = await page.evaluate((t) => {
      for (let dy = -1; dy <= 2; dy += 1) {
        for (let dz = -2; dz <= 2; dz += 1) {
          for (let dx = -2; dx <= 2; dx += 1) {
            const cell = { x: t.x + dx, y: t.y + dy, z: t.z + dz };
            if (window.__vf.blockAt(cell.x, cell.y, cell.z) === 'torch') return cell;
          }
        }
      }
      return null;
    }, wall);
    if (found) {
      lit = found;
      break;
    }
  }
  if (!lit) throw new Error('no torch placed');
  say(`torch at ${lit.x},${lit.y},${lit.z}`);
  await page.evaluate((v) => window.__vf.teleport(v.x, v.y, v.z), { x: lit.x + 0.5, y: lit.y, z: lit.z + 2.5 });
  await sleep(500);
  await page.evaluate((t) => {
    const info = window.__vf.info();
    const eyeY = info.y + 1.62;
    const dx = t.x + 0.5 - info.x;
    const dy = t.y + 1.1 - eyeY;
    const dz = t.z + 0.5 - info.z;
    window.__vf.look(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
  }, lit);
  await sleep(800);
  mkdirSync(dirname(out), { recursive: true });
  if (mode === 'nosprites') await page.evaluate(() => window.__vf.hideFireSprites?.(true));
  if (mode === 'nomotes') await page.evaluate(() => window.__vf.hideMotes?.(true));
  await sleep(600);
  await page.screenshot({ path: out });
  say(`shot ${out}`);
} catch (error) {
  console.error(`[probe] failed: ${error?.message ?? error}`);
  process.exitCode = 1;
} finally {
  setTimeout(() => process.exit(process.exitCode ?? 0), 1500);
  await browser.close().catch(() => {});
  server.kill('SIGTERM');
}
