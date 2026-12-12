/**
 * Fresh frames for the README, all from the current build:
 *   docs/screens/village-noon.png, forest-golden.png, cave-torch.png,
 *   chest-panel.png (1280x720), chest-panel-phone.png (390x844).
 *
 * The cave frame is only written when a torch is really in the world: the tool
 * places it, reads the block back with blockAt and skips the shot otherwise.
 *
 * Usage: npm run build && node tools/capture/frames.mjs
 */

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';
import { launchBrowser, newWorld, openGame, sleep, startServer } from '../playthrough/harness.mjs';
import { openWorld } from './rig.mjs';

const SEED = 36657;
const port = 4195;
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const outDir = join(root, 'docs/screens');
mkdirSync(outDir, { recursive: true });
const say = (text) => console.log(`[frames] ${text}`);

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
  const spawn = await page.evaluate(() => window.__vf.spawn());
  await page.evaluate((q) => window.__vf.settle(Math.floor(q.x), Math.floor(q.z), 4), spawn);

  const shot = async (name) => {
    await page.screenshot({ path: join(outDir, `${name}.png`) });
    say(`shot ${name}`);
  };

  /** Put the camera at a point, look at a target, settle, and wait a frame. */
  const place = async (camera, aim) => {
    await page.evaluate((v) => window.__vf.setTime(v), camera.time);
    await page.evaluate((v) => window.__vf.teleport(v.x, v.y, v.z), camera);
    await page.evaluate((v) => window.__vf.settle(Math.floor(v.x), Math.floor(v.z)), camera);
    await sleep(600);
    const want = await page.evaluate((target) => {
      const info = window.__vf.info();
      const eyeY = info.y + 1.62;
      const dx = target.x - info.x;
      const dy = target.y - eyeY;
      const dz = target.z - info.z;
      return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
    }, aim);
    await page.evaluate((v) => window.__vf.look(v.yaw, v.pitch), want);
    await sleep(900);
  };

  // 1. Village at noon, standing on the plaza side with the fire in view.
  const { world, sample } = await openWorld(SEED);
  const site = world.spawnVillageSite(SEED, { sample: (x, z) => sample(x, z) });
  if (!site) throw new Error('no spawn village');
  const floor = sample(site.x, site.z).height;
  await page.evaluate((q) => window.__vf.settle(q.x, q.z), { x: site.x, z: site.z });
  const fire =
    (await page.evaluate((q) => window.__vf.findBlocks(['emberore', 'campfire'], q.x, q.z, 20)[0] ?? null, {
      x: site.x,
      z: site.z,
    })) ?? { x: site.x - 3, y: floor + 2, z: site.z + 3 };
  const plaza = { x: site.x + 0.5, z: site.z + 0.5 };
  const away = { x: plaza.x - (fire.x + 0.5), z: plaza.z - (fire.z + 0.5) };
  const span = Math.hypot(away.x, away.z) || 1;
  const feet = { x: fire.x + 0.5 + (away.x / span) * 6, z: fire.z + 0.5 + (away.z / span) * 6 };
  await place({ time: 12, x: feet.x, y: fire.y - 1, z: feet.z }, { x: fire.x + 0.5, y: fire.y + 1, z: fire.z + 0.5 });
  say(`village: fire ${fire.x},${fire.y},${fire.z} eye ${feet.x.toFixed(1)},${(fire.y - 1 + 1.62).toFixed(1)},${feet.z.toFixed(1)}`);
  await shot('village-noon');

  // 2. Forest at golden hour: the nearest timber cluster, trunk in the middle.
  const logs = await page.evaluate((p) => window.__vf.findBlocks(['timber', 'cherrylog'], p.x, p.z, 48), spawn);
  const trunk = logs[Math.floor(logs.length / 2)] ?? null;
  if (trunk) {
    await page.evaluate((q) => window.__vf.settle(q.x, q.z, 3), trunk);
    const ground = sample(trunk.x + 6, trunk.z + 6).height;
    await place(
      { time: 16.5, x: trunk.x + 6.5, y: ground, z: trunk.z + 6.5 },
      { x: trunk.x + 0.5, y: trunk.y + 2.5, z: trunk.z + 0.5 },
    );
    const groundAtFeet = await page.evaluate((q) => window.__vf.blockAt(q.x, q.y - 1, q.z) !== null, {
      x: Math.floor(trunk.x + 6.5),
      y: ground,
      z: Math.floor(trunk.z + 6.5),
    });
    say(`forest: trunk ${trunk.x},${trunk.y},${trunk.z} | ground under the camera ${groundAtFeet ? 'solid' : 'AIR, frame may look odd'}`);
    await shot('forest-golden');
  } else {
    say('forest: no timber within 48 blocks of spawn, frame skipped');
  }

  // 3. Cave with a lit torch: place, read back, and shoot only on success.
  const cave = await page.evaluate(() => window.__vf.findCave());
  if (!cave) {
    say('cave: no standable cave cell in the loaded chunks, frame skipped');
  } else {
    await page.evaluate((v) => window.__vf.setTime(v), 21.5);
    await page.evaluate((q) => window.__vf.teleport(q.x + 0.5, q.y, q.z + 0.5), cave);
    await page.evaluate((q) => window.__vf.settle(q.x, q.z, 2), cave);
    await sleep(900);
    const target = { x: cave.torch.x, y: cave.torch.y, z: cave.torch.z };
    await page.evaluate((t) => window.__vf.aimAt(t.x, t.y, t.z), target);
    await sleep(300);
    await page.evaluate(() => {
      window.__vf.setInventory([{ itemId: 'block:torch', count: 4 }]);
      window.__vf.select(0);
    });
    await sleep(200);
    await page.evaluate((t) => window.__vf.aimAt(t.x, t.y, t.z), target);
    await page.evaluate(() => window.__vf.place());
    await sleep(800);
    const at = await page.evaluate((t) => window.__vf.blockAt(t.x, t.y, t.z), target);
    const adjacent = await page.evaluate((t) => {
      const corners = [
        { x: t.x + 1, y: t.y, z: t.z },
        { x: t.x - 1, y: t.y, z: t.z },
        { x: t.x, y: t.y, z: t.z + 1 },
        { x: t.x, y: t.y, z: t.z - 1 },
      ];
      for (const cell of corners) {
        if (window.__vf.blockAt(cell.x, cell.y, cell.z) === 'torch') return cell;
      }
      return null;
    }, target);
    say(`cave: torch cell ${target.x},${target.y},${target.z} holds ${at === null ? 'air' : at} | neighbour torch ${adjacent ? `${adjacent.x},${adjacent.y},${adjacent.z}` : 'none'}`);
    if (at === 'torch' || adjacent) {
      const lit = at === 'torch' ? target : adjacent;
      await page.evaluate((t) => window.__vf.aimAt(t.x, t.y, t.z), lit);
      await sleep(900);
      const check = await page.evaluate((t) => window.__vf.blockAt(t.x, t.y, t.z), lit);
      if (check === 'torch') {
        await shot('cave-torch');
      } else {
        say(`cave: torch was there then read ${check}, frame skipped`);
      }
    } else {
      say('cave: placement failed, frame skipped and the old file is left alone');
    }
  }

  // 4. Chest panel at 1280 and 390, with stacks in it.
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  await page.evaluate((q) => window.__vf.teleport(q.x + 2, q.y + 1, q.z + 2), spawn);
  await page.evaluate((q) => window.__vf.setTime(12), null);
  await sleep(400);
  await page.evaluate(() => window.__vf.setInventory([{ itemId: 'block:chest', count: 1 }]));
  await page.evaluate(() => window.__vf.select(0));
  const info = await page.evaluate(() => window.__vf.info());
  await page.evaluate((p) => window.__vf.aimAt(Math.floor(p.x), Math.floor(p.y) - 1, Math.floor(p.z) + 1), info);
  await sleep(300);
  await page.evaluate(() => window.__vf.place());
  await sleep(700);
  const chest = await page.evaluate(
    (p) => window.__vf.findBlocks(['chest'], Math.floor(p.x), Math.floor(p.z), 4)[0] ?? null,
    info,
  );
  if (chest) {
    await page.evaluate(() =>
      window.__vf.setInventory([
        { itemId: 'block:torch', count: 3 },
        { itemId: 'block:timber', count: 12 },
        { itemId: 'block:planks', count: 20 },
        { itemId: 'wood_pick', count: 1 },
      ]),
    );
    await page.evaluate((c) => window.__vf.openChest(c.x, c.y, c.z), chest);
    await sleep(300);
    await page.evaluate(() => {
      const ids = window.__vf.inventorySlots();
      for (let index = 0; index < ids.length; index += 1) {
        if (ids[index]) window.__vf.moveItem(`inv:${index}`, 'chest:0');
      }
    });
    await sleep(400);
    const held = await page.evaluate((c) => window.__vf.chestAt(c.x, c.y, c.z), chest);
    say(`chest: ${held.filter((slot) => slot !== null).length} stacks in the panel`);
    await shot('chest-panel');
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
    await sleep(700);
    await shot('chest-panel-phone');
    await page.evaluate(() => window.__vf.closePanel());
  } else {
    say('chest: no chest block after placing, frames skipped');
  }
} catch (error) {
  console.error(`[frames] failed: ${error?.message ?? error}`);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
