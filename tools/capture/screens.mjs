/**
 * All-screen capture: title, loading, HUD, inventory, crafting, trade, chest,
 * pause, settings, and a death screen if one exists, at 1280x720 and 390x844.
 *
 * This VM has no system fonts, so the tool loads one test font from disk. The
 * game's own font stack is not touched.
 *
 * Usage: npm run build && node tools/capture/screens.mjs
 */

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';
import { launchBrowser, newWorld, openGame, sleep, startServer } from '../playthrough/harness.mjs';
import { openWorld } from './rig.mjs';

const SEED = 36657;
const port = 4191;
const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(resolve(here, '../..'), 'docs/frames/screens');
mkdirSync(outDir, { recursive: true });

const ITEMS = [
  'block:timber',
  'block:planks',
  'block:torch',
  'block:chest',
  'block:lantern',
  'block:blanket_rose',
  'wood_pick',
  'block:stone',
  'block:crafting_table',
  'stick',
];

const say = (text) => console.log(`[screens] ${text}`);

const server = await startServer(port);
const browser = await launchBrowser(puppeteer);
const page = await openGame(browser, port, 'debug=1&quality=high');

/** Shot helper: names the file, logs the size, and never throws. */
async function shot(name) {
  const file = join(outDir, `${name}.png`);
  try {
    await page.screenshot({ path: file });
    say(`shot ${name}`);
  } catch (error) {
    say(`shot ${name} failed: ${error?.message ?? error}`);
  }
}

/** Panel and text numbers for the log. */
async function probe(name) {
  const report = await page.evaluate(() => {
    const panel = document.querySelector('.vf-overlay .vf-panel, .vf-panel');
    const box = panel ? panel.getBoundingClientRect() : null;
    const texts = [];
    for (const element of document.querySelectorAll('.vf-overlay *')) {
      const label = (element.textContent ?? '').trim();
      if (!label || element.children.length > 0) continue;
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      texts.push({
        text: label.slice(0, 18),
        rect: [Math.round(rect.x), Math.round(rect.y), Math.round(rect.width), Math.round(rect.height)],
        font: style.fontSize,
      });
      if (texts.length >= 6) break;
    }
    return {
      viewport: [window.innerWidth, window.innerHeight],
      panel: box ? [Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height)] : null,
      scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
      texts,
    };
  });
  say(`${name} probe ${JSON.stringify(report)}`);
}

/** Ask the world for a villager and open its trade panel. */
async function openTrade() {
  // Villagers only publish near the village, so stand on the village site first.
  const { world, sample } = await openWorld(SEED);
  const site = world.spawnVillageSite(SEED, { sample: (x, z) => sample(x, z) });
  if (site) {
    await page.evaluate((q) => window.__vf.settle(Math.floor(q.x), Math.floor(q.z), 4), site);
    await page.evaluate((q) => window.__vf.teleport(q.x + 0.5, q.y + 1, q.z + 0.5), site);
  }
  let found = [];
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline && found.length === 0) {
    await sleep(500);
    found = await page.evaluate(() => (window.__vfVillagers ? window.__vfVillagers.list() : []));
  }
  const villager = found[0] ?? null;
  if (!villager) return false;
  await page.evaluate((v) => window.__vf.teleport(v.x + 1.5, v.y, v.z + 1.5), villager);
  await page.evaluate((v) => window.__vf.aimAt(Math.floor(v.x), Math.floor(v.y) + 1, Math.floor(v.z)), villager);
  await sleep(300);
  for (let attempt = 0; attempt < 6; attempt += 1) {
    if (await page.evaluate(() => window.__vf.talk())) return true;
    await sleep(300);
  }
  return false;
}

try {
  const fontPath = join(homedir(), '.fonts/Roboto.ttf');
  if (existsSync(fontPath)) {
    const base64 = readFileSync(fontPath).toString('base64');
    await page.addStyleTag({
      content: `@font-face{font-family:"VF Test";src:url(data:font/ttf;base64,${base64}) format('truetype')}*{font-family:"VF Test",sans-serif !important}`,
    });
  } else {
    say('no test font: text will not render');
  }

  for (const size of [
    { name: '1280', width: 1280, height: 720 },
    { name: '844', width: 390, height: 844 },
  ]) {
    await page.setViewport({ width: size.width, height: size.height, deviceScaleFactor: 1 });
    // Back to the title screen for the title and loading shots.
    const atTitle = await page.evaluate(() => Boolean(document.querySelector('[data-action="play"]')));
    if (!atTitle) {
      await page.keyboard.press('Escape');
      await sleep(400);
      await page.click('[data-action="title"]').catch(() => {});
      await sleep(600);
    }
    await shot(`title-${size.name}`);
    await probe(`title-${size.name}`);

    await page.click('[data-action="play"]').catch(() => {});
    await sleep(350);
    await shot(`loading-${size.name}`);
    await page.waitForFunction(() => window.__vf && window.__vf.ready(), { timeout: 300000 });
  // Capture-only: no aimed-block wireframe or hover outline in a frame.
  await page.evaluate(() => window.__vf.setSelectionVisible?.(false));
    await sleep(800);
    await shot(`hud-${size.name}`);
    await probe(`hud-${size.name}`);

    await newWorld(page, String(SEED)).catch(() => {});
    await sleep(1200);
    const spawn = await page.evaluate(() => window.__vf.spawn());
    await page.evaluate((q) => window.__vf.settle(Math.floor(q.x), Math.floor(q.z), 3), spawn);

    // Inventory, then the same panel with a recipe in the grid.
    await page.evaluate(() => window.__vf.setInventory([{ itemId: 'block:timber', count: 12 }, { itemId: 'block:planks', count: 20 }, { itemId: 'stick', count: 8 }, { itemId: 'wood_pick', count: 1 }]));
    await page.evaluate(() => window.__vf.openInventory(true, 3));
    await sleep(500);
    await shot(`inventory-${size.name}`);
    await probe(`inventory-${size.name}`);
    await page.evaluate(() =>
      window.__vf.setCrafting([
        { itemId: 'block:planks', count: 1 },
        { itemId: 'block:planks', count: 1 },
        { itemId: 'block:planks', count: 1 },
        null,
        { itemId: 'stick', count: 1 },
        null,
        null,
        { itemId: 'stick', count: 1 },
        null,
      ]),
    );
    await sleep(400);
    await shot(`crafting-${size.name}`);
    await probe(`crafting-${size.name}`);
    await page.evaluate(() => window.__vf.openInventory(false));
    await sleep(300);

    // Trade, if the village publishes a villager.
    const traded = await openTrade();
    if (traded) {
      await sleep(500);
      await shot(`trade-${size.name}`);
      await probe(`trade-${size.name}`);
      await page.evaluate(() => window.__vf.closePanel());
    } else {
      say(`trade-${size.name}: no villager was published`);
    }
    await sleep(300);

    // Chest with 27 stacks.
    await page.evaluate((q) => window.__vf.teleport(q.x + 2, q.y + 1, q.z + 2), spawn);
    await sleep(400);
    await page.evaluate(() => window.__vf.setInventory([{ itemId: 'block:chest', count: 1 }]));
    await page.evaluate(() => window.__vf.select(0));
    const info = await page.evaluate(() => window.__vf.info());
    await page.evaluate((p) => window.__vf.aimAt(Math.floor(p.x), Math.floor(p.y) - 1, Math.floor(p.z) + 1), info);
    await sleep(300);
    await page.evaluate(() => window.__vf.place());
    await sleep(700);
    let cells = await page.evaluate((p) => window.__vf.findBlocks(['chest'], Math.floor(p.x), Math.floor(p.z), 4), info);
    const chest = cells[0] ?? null;
    if (chest) {
      const stacks = Array.from({ length: 27 }, (_, index) => ({
        itemId: ITEMS[index % ITEMS.length],
        count: index % 3 === 0 ? 64 : 12 + index,
      }));
      await page.evaluate((list) => window.__vf.setInventory(list), stacks);
      await page.evaluate((c) => window.__vf.openChest(c.x, c.y, c.z), chest);
      await sleep(300);
      await page.evaluate(() => {
        const ids = window.__vf.inventorySlots();
        for (let index = 0; index < ids.length; index += 1) {
          if (ids[index]) window.__vf.moveItem(`inv:${index}`, 'chest:0');
        }
        // Backpack slots are not in the hotbar list: move them by hand.
        for (let index = 9; index < 36; index += 1) {
          window.__vf.moveItem(`inv:${index}`, 'chest:0');
        }
      });
      await sleep(400);
      const contents = await page.evaluate((c) => window.__vf.chestAt(c.x, c.y, c.z), chest);
      say(`chest-${size.name}: ${contents.filter((slot) => slot !== null).length} of 27 slots filled`);
      await page.evaluate(() => window.__vf.closePanel());
      await sleep(200);
      await page.evaluate((c) => window.__vf.openChest(c.x, c.y, c.z), chest);
      await sleep(400);
      await shot(`chest-${size.name}`);
      await probe(`chest-${size.name}`);
      await page.evaluate(() => window.__vf.closePanel());
    } else {
      say(`chest-${size.name}: no chest block found`);
    }
    await sleep(300);

    // Pause menu, then settings from it.
    // The key the game listens for: a keydown on the window with code Escape.
    await page.evaluate(() =>
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true })),
    );
    await sleep(600);
    const paused = await page.evaluate(() => Boolean(document.querySelector('[data-action="resume"]')));
    if (paused) {
      await shot(`pause-${size.name}`);
      await probe(`pause-${size.name}`);
      await page.click('[data-action="settings"]').catch(() => {});
      await sleep(600);
      await shot(`settings-${size.name}`);
      await probe(`settings-${size.name}`);
      await page.keyboard.press('Escape');
      await sleep(300);
      await page.keyboard.press('Escape');
      await sleep(300);
    } else {
      say(`pause-${size.name}: Escape opened no pause menu`);
    }

    const death = await page.evaluate(() =>
      Boolean(document.querySelector('[data-death], .vf-death, [data-action="respawn"]')),
    );
    say(`death-${size.name}: ${death ? 'a death screen exists' : 'the game has no death or respawn screen'}`);
  }
  say(`frames in ${outDir}`);
} catch (error) {
  const stack = String(error?.stack ?? '').split('\n').slice(0, 12).join('\n');
  console.error(`[screens] failed: ${error?.message ?? error}\n${stack}`);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
