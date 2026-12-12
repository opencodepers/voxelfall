/**
 * Torch light probe and the two night frames.
 *
 * 1. Puts a torch in a cave, then aims the camera at the stone floor at 1, 2, 3
 *    and 4 blocks from it and reports the mean colour of that face.
 * 2. Writes docs/screens/cave-torch.png: camera two blocks back and about 20
 *    degrees to one side, preferring a cell where two walls meet.
 * 3. Writes docs/screens/village-night.png: the camera cell is chosen by a
 *    clear-line test from the eye point to the campfire's own block.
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
  // Capture-only: no aimed-block wireframe or hover outline in a frame.
  await page.evaluate(() => window.__vf.setSelectionVisible?.(false));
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

  /**
   * Walk the ray from an eye point to a target in 0.2-block steps and report the
   * first solid cell it hits, or null when the line is clear. Runs in the page so
   * one call makes many blockAt reads.
   */
  const clearLine = (eye, target, ignore) =>
    page.evaluate(
      (from, to, skip) => {
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const dz = to.z - from.z;
        const steps = Math.ceil(Math.hypot(dx, dy, dz) / 0.2);
        for (let step = 1; step < steps; step += 1) {
          const t = step / steps;
          const cell = {
            x: Math.floor(from.x + dx * t),
            y: Math.floor(from.y + dy * t),
            z: Math.floor(from.z + dz * t),
          };
          if (cell.x === skip.x && cell.y === skip.y && cell.z === skip.z) continue;
          const block = window.__vf.blockAt(cell.x, cell.y, cell.z);
          if (block !== null) return { x: cell.x, y: cell.y, z: cell.z, block };
        }
        return null;
      },
      eye,
      target,
      ignore,
    );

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
        const block = window.__vf.blockAt(t.x + d.dx * step, t.y - 1, t.z + d.dz * step);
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
    const perp = { dx: -floor.dir.dz, dz: floor.dir.dx };
    for (let step = 1; step <= 4; step += 1) {
      const face = {
        x: lit.x + floor.dir.dx * step + 0.5,
        y: lit.y - 1,
        z: lit.z + floor.dir.dz * step + 0.5,
      };
      const feet = { x: face.x + perp.dx * 1.5, y: lit.y, z: face.z + perp.dz * 1.5 };
      await page.evaluate((v) => window.__vf.teleport(v.x, v.y, v.z), feet);
      await sleep(250);
      await page.evaluate((v) => window.__vf.settle(Math.floor(v.x), Math.floor(v.z)), feet);
      await sleep(250);
      await aim({ x: face.x, y: face.y + 0.98, z: face.z });
      const mean = await middleColour();
      say(`${step} block${step === 1 ? '' : 's'}: mean rgb(${mean.r}, ${mean.g}, ${mean.b})`);
    }
  }

  // --- cave-torch.png: two blocks back, about 20 degrees to one side ----------
  // Candidate cells sit on a ring of 2 blocks around the torch, turned 20
  // degrees off the straight-back line. A candidate is kept only when the eye
  // cell is air, both feet cells are solid, and the line from the eye to the
  // torch block is clear. Cells with two solid side walls come first, so the
  // amber pool lands in a corner.
  const torchTarget = { x: lit.x + 0.5, y: lit.y + 0.5, z: lit.z + 0.5 };
  const straight = Math.atan2(lit.z - cave.z, lit.x - cave.x);
  const picks = [];
  for (const turn of [0.35, -0.35, 0.7, -0.7, 0, 0.9, -0.9]) {
    for (let extra = 0; extra <= 1.5; extra += 0.5) {
      const angle = straight + turn + extra;
      picks.push({
        x: Math.floor(torchTarget.x + Math.cos(angle) * 2),
        y: lit.y,
        z: Math.floor(torchTarget.z + Math.sin(angle) * 2),
        angle,
      });
    }
  }
  let caveCamera = null;
  for (const candidate of picks) {
    const state = await page.evaluate((c) => {
      const at = (x, y, z) => window.__vf.blockAt(x, y, z);
      const sides = [
        at(c.x + 1, c.y, c.z),
        at(c.x - 1, c.y, c.z),
        at(c.x, c.y, c.z + 1),
        at(c.x, c.y, c.z - 1),
      ].filter((block) => block !== null).length;
      return {
        feetSolid: at(c.x, c.y - 1, c.z) !== null,
        bodyAir: at(c.x, c.y, c.z) === null,
        headAir: at(c.x, c.y + 1, c.z) === null,
        sides,
      };
    }, candidate);
    if (!state.feetSolid || !state.bodyAir || !state.headAir) continue;
    const eye = { x: candidate.x + 0.5, y: candidate.y + 1.62, z: candidate.z + 0.5 };
    const hit = await clearLine(eye, torchTarget, lit);
    if (hit) continue;
    const distance = Math.hypot(torchTarget.x - eye.x, torchTarget.z - eye.z);
    caveCamera = { ...candidate, sides: state.sides, distance };
    say(
      `cave camera ${candidate.x},${candidate.y},${candidate.z} | walls at sides ${state.sides} | sight clear | ${distance.toFixed(2)} blocks`,
    );
    break;
  }
  if (!caveCamera) {
    say('no cave camera cell with a clear line to the torch, keeping the old frame');
  } else {
    const feet = { x: caveCamera.x + 0.5, y: caveCamera.y, z: caveCamera.z + 0.5 };
    await page.evaluate((v) => window.__vf.teleport(v.x, v.y, v.z), feet);
    await sleep(300);
    await page.evaluate((v) => window.__vf.settle(Math.floor(v.x), Math.floor(v.z), 2), feet);
    await sleep(300);
    // Aim above the torch: the crosshair block outline then sits high in the
    // frame and never covers the torch itself.
    // Aim a little above the flame: the crosshair block outline then lands on
    // the wall above and leaves the torch clear.
    await aim({ x: torchTarget.x, y: lit.y + 1.2, z: torchTarget.z });
    await sleep(800);
    const stillThere = await page.evaluate((t) => window.__vf.blockAt(t.x, t.y, t.z), lit);
    say(`cave frame: torch still ${stillThere} | camera ${caveCamera.x},${caveCamera.y},${caveCamera.z}`);
    if (stillThere === 'torch') {
      await page.screenshot({ path: join(outDir, 'cave-torch.png') });
      say('shot cave-torch');
    }
  }

  // --- village-night.png: camera chosen by a clear line to the campfire ------
  const { world, sample } = await openWorld(SEED);
  const site = world.spawnVillageSite(SEED, { sample: (x, z) => sample(x, z) });
  if (!site) throw new Error('no spawn village');
  await page.evaluate((q) => window.__vf.settle(q.x, q.z, 4), { x: site.x, z: site.z });
  await sleep(900);
  const fire = await page.evaluate(
    (q) => window.__vf.findBlocks(['campfire', 'emberore'], q.x, q.z, 24)[0] ?? null,
    { x: site.x, z: site.z },
  );
  if (!fire) throw new Error('no campfire at the village site');
  const fireTarget = { x: fire.x + 0.5, y: fire.y + 0.5, z: fire.z + 0.5 };
  const ring = [];
  // Farthest ring first: the fire has to be in frame with sky above it, and a
  // camera 3 blocks away fills the frame with one block face.
  for (let radius = 7; radius >= 4; radius -= 1) {
    for (let step = 0; step < 16; step += 1) {
      const angle = (step / 16) * Math.PI * 2;
      ring.push({
        x: Math.floor(fireTarget.x + Math.cos(angle) * radius),
        y: fire.y,
        z: Math.floor(fireTarget.z + Math.sin(angle) * radius),
        radius,
        angle,
      });
    }
  }
  let nightCamera = null;
  for (const candidate of ring) {
    const state = await page.evaluate((c) => {
      const at = (x, y, z) => window.__vf.blockAt(x, y, z);
      return {
        feetSolid: at(c.x, c.y - 1, c.z) !== null,
        bodyAir: at(c.x, c.y, c.z) === null,
        headAir: at(c.x, c.y + 1, c.z) === null,
      };
    }, candidate);
    if (!state.feetSolid || !state.bodyAir || !state.headAir) continue;
    const eye = { x: candidate.x + 0.5, y: candidate.y + 1.62, z: candidate.z + 0.5 };
    const hit = await clearLine(eye, fireTarget, fire);
    if (hit) continue;
    const reach = Math.hypot(fireTarget.x - eye.x, fireTarget.z - eye.z);
    nightCamera = { ...candidate, reach };
    say(`night camera ${candidate.x},${candidate.y},${candidate.z} | sight clear to the fire | ${reach.toFixed(2)} blocks`);
    break;
  }
  if (!nightCamera) {
    say('no cell with a clear line to the campfire, keeping the old frame');
  } else {
    const feet = { x: nightCamera.x + 0.5, y: nightCamera.y, z: nightCamera.z + 0.5 };
    await page.evaluate(() => window.__vf.setTime(21.4));
    await page.evaluate((v) => window.__vf.teleport(v.x, v.y, v.z), feet);
    await sleep(300);
    await page.evaluate((v) => window.__vf.settle(Math.floor(v.x), Math.floor(v.z)), feet);
    await sleep(600);
    // Aim above the fire, so the campfire sits in the lower half and the stars
    // fill the top, and the crosshair outline lands on nothing.
    await aim({ x: fireTarget.x, y: fire.y + 1.5, z: fireTarget.z });
    await sleep(900);
    await page.screenshot({ path: join(outDir, 'village-night.png') });
    say(`shot village-night, fire ${fire.x},${fire.y},${fire.z}`);
  }
} catch (error) {
  console.error(`[torch] failed: ${error?.message ?? error}`);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
