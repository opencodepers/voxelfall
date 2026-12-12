/**
 * Torch light probe and the two night frames.
 *
 * 1. Puts a torch in a cave, then aims the camera at the stone floor at 1, 2, 3
 *    and 4 blocks from it and reports the mean colour of that face, so the
 *    gradient can be read as numbers.
 * 2. Writes docs/screens/cave-torch.png and docs/screens/village-night.png.
 *
 * Usage: npm run build && node tools/capture/torch-light.mjs
 */

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';
import { launchBrowser, newWorld, openGame, sleep, startServer } from '../playthrough/harness.mjs';
import { openWorld } from './rig.mjs';

const SEED = 36657;
const port = 4196;
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const outDir = join(root, 'docs/screens');
mkdirSync(outDir, { recursive: true });
const say = (text) => console.log(`[torch] ${text}`);

const server = await startServer(port);
const browser = await launchBrowser(puppeteer);
try {
  const page = await openGame(browser, port, 'debug=1&quality=high');
  const fontPath = join(homedir(), '.fonts/Roboto.ttf');
  if (existsSync(fontPath)) {
    const base64 = readFileSync(fontPath).toString('base64');
    await page.addStyleTag({
      content: `@font-face{font-family:"VF Test";src:url(data:font/ttf;base64,${base64}) format('truetype')}*{font-family:"VF Test",sans-serif !important}`,
    });
  }
  await page.click('[data-action="play"]').catch(() => {});
  await page.waitForFunction(() => window.__vf && window.__vf.ready(), { timeout: 300000 });
  await newWorld(page, String(SEED)).catch(() => {});
  await sleep(1200);

  /** Mean colour of the 60x60 pixels at the centre of the view. */
  const middleColour = async () => {
    const png = await page.screenshot({
      clip: { x: 610, y: 330, width: 60, height: 60 },
      encoding: 'base64',
    });
    return page.evaluate(async (data) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(image, 0, 0);
      const px = ctx.getImageData(0, 0, image.width, image.height).data;
      let r = 0;
      let g = 0;
      let b = 0;
      const n = px.length / 4;
      for (let i = 0; i < px.length; i += 4) {
        r += px[i];
        g += px[i + 1];
        b += px[i + 2];
      }
      return { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n) };
    }, png);
  };

  const aim = async (target) => {
    const want = await page.evaluate((t) => {
      const info = window.__vf.info();
      const eyeY = info.y + 1.62;
      const dx = t.x - info.x;
      const dy = t.y - eyeY;
      const dz = t.z - info.z;
      return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
    }, target);
    await page.evaluate((v) => window.__vf.look(v.yaw, v.pitch), want);
    await sleep(500);
  };

  // --- A torch in a cave ------------------------------------------------------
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
    const placed = await page.evaluate(() => window.__vf.place());
    await sleep(500);
    const found = await page.evaluate((t) => {
      for (let dx = -2; dx <= 2; dx += 1) {
        for (let dy = -1; dy <= 2; dy += 1) {
          for (let dz = -2; dz <= 2; dz += 1) {
            const cell = { x: t.x + dx, y: t.y + dy, z: t.z + dz };
            if (window.__vf.blockAt(cell.x, cell.y, cell.z) === 'torch') return cell;
          }
        }
      }
      return null;
    }, wall);
    say(`wall ${wall.x},${wall.y},${wall.z}: place() ${placed} | torch ${found ? `${found.x},${found.y},${found.z}` : 'none'}`);
    if (found) {
      lit = found;
      break;
    }
  }
  if (!lit) throw new Error('no torch placed');

  // --- Gradient on the floor at 1, 2, 3 and 4 blocks --------------------------
  const floor = await page.evaluate((t) => {
    const dirs = [
      { dx: 1, dz: 0 },
      { dx: -1, dz: 0 },
      { dx: 0, dz: 1 },
      { dx: 0, dz: -1 },
    ];
    for (const d of dirs) {
      const cells = [];
      for (let step = 1; step <= 4; step += 1) {
        const cell = { x: t.x + d.dx * step, y: t.y - 1, z: t.z + d.dz * step };
        const block = window.__vf.blockAt(cell.x, cell.y, cell.z);
        if (block !== 'stone') break;
        cells.push(block);
      }
      if (cells.length === 4) return { dir: d, row: cells };
    }
    return null;
  }, lit);
  if (!floor) {
    say('no 4-block stone floor run from the torch, gradient skipped');
  } else {
    // Stand beside the run, feet on the cave floor, and look down at the top
    // face of the block one, two, three and four steps from the torch.
    const perp = { dx: -floor.dir.dz, dz: floor.dir.dx };
    const means = [];
    for (let step = 1; step <= 4; step += 1) {
      const face = {
        x: lit.x + floor.dir.dx * step + 0.5,
        y: lit.y - 1,
        z: lit.z + floor.dir.dz * step + 0.5,
      };
      const feet = { x: face.x + perp.dx * 1.5, y: lit.y, z: face.z + perp.dz * 1.5 };
      await page.evaluate((v) => window.__vf.teleport(v.x, v.y, v.z), feet);
      await sleep(300);
      await page.evaluate((v) => window.__vf.settle(Math.floor(v.x), Math.floor(v.z)), feet);
      await sleep(300);
      await aim({ x: face.x, y: face.y + 1 - 0.02, z: face.z });
      await sleep(300);
      const mean = await middleColour();
      means.push(mean);
      say(`${step} block${step === 1 ? '' : 's'}: mean rgb(${mean.r}, ${mean.g}, ${mean.b})`);
    }
    if (means.length === 4) {
      const dark = means[3];
      const near = means[0];
      say(`near minus far: rgb(${near.r - dark.r}, ${near.g - dark.g}, ${near.b - dark.b})`);
    }
  }

  // --- cave-torch.png ---------------------------------------------------------
  const camera = { x: lit.x + 0.5, y: lit.y, z: lit.z + 3.5 };
  await page.evaluate((v) => window.__vf.teleport(v.x, v.y, v.z), camera);
  await sleep(400);
  await aim({ x: lit.x + 0.5, y: lit.y + 0.5, z: lit.z + 0.5 });
  await sleep(700);
  await page.screenshot({ path: join(outDir, 'cave-torch.png') });
  say(`shot cave-torch from 3 blocks at torch ${lit.x},${lit.y},${lit.z}`);

  // --- village-night.png ------------------------------------------------------
  // Stand on the plaza side of the campfire, the same line the noon frame uses,
  // so the camera is in the open and not inside a house wall.
  const { world, sample } = await openWorld(SEED);
  const site = world.spawnVillageSite(SEED, { sample: (x, z) => sample(x, z) });
  if (!site) throw new Error('no spawn village');
  const spawn = { x: site.x, z: site.z };
  await page.evaluate((q) => window.__vf.settle(q.x, q.z, 4), spawn);
  await sleep(900);
  const fire = await page.evaluate(
    (q) => window.__vf.findBlocks(['campfire', 'emberore'], q.x, q.z, 24)[0] ?? null,
    spawn,
  );
  if (fire) {
    const away = { x: site.x + 0.5 - (fire.x + 0.5), z: site.z + 0.5 - (fire.z + 0.5) };
    const span = Math.hypot(away.x, away.z) || 1;
    const feet = { x: fire.x + 0.5 + (away.x / span) * 6, y: fire.y - 1, z: fire.z + 0.5 + (away.z / span) * 6 };
    await page.evaluate(() => window.__vf.setTime(21.4));
    await page.evaluate((v) => window.__vf.teleport(v.x, v.y, v.z), feet);
    await page.evaluate((v) => window.__vf.settle(Math.floor(v.x), Math.floor(v.z)), feet);
    await sleep(700);
    await aim({ x: fire.x + 0.5, y: fire.y + 0.6, z: fire.z + 0.5 });
    await sleep(900);
    const inside = await page.evaluate((v) => window.__vf.blockAt(Math.floor(v.x), Math.floor(v.y) + 1, Math.floor(v.z)), feet);
    say(`village-night camera ${feet.x.toFixed(1)},${feet.y},${feet.z.toFixed(1)} | head cell ${inside === null ? 'air' : inside}`);
    await page.screenshot({ path: join(outDir, 'village-night.png') });
  } else {
    say('no campfire near the village site, village-night skipped');
  }
} catch (error) {
  console.error(`[torch] failed: ${error?.message ?? error}`);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
