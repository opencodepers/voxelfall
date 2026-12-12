/**
 * The three panels the screen pass could not open: settings (from the title),
 * the trade panel (with a published villager) and the pause menu.
 *
 * Usage: npm run build && node tools/capture/panels.mjs
 */

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';
import { launchBrowser, newWorld, openGame, sleep, startServer } from '../playthrough/harness.mjs';
import { openWorld } from './rig.mjs';

const SEED = 36657;
const port = 4193;
const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(resolve(here, '../..'), 'docs/frames/screens');
mkdirSync(outDir, { recursive: true });
const say = (text) => console.log(`[panels] ${text}`);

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

  for (const size of [
    { name: '1280', width: 1280, height: 720 },
    { name: '844', width: 390, height: 844 },
  ]) {
    await page.setViewport({ width: size.width, height: size.height, deviceScaleFactor: 1 });
    await sleep(600);

    // Settings straight from the title screen.
    const atTitle = await page.evaluate(() => Boolean(document.querySelector('[data-action="settings"]')));
    if (atTitle) {
      await page.click('[data-action="settings"]').catch(() => {});
      await sleep(700);
      await page.screenshot({ path: join(outDir, `settings-${size.name}.png`) });
      say(`shot settings-${size.name}`);
      await page.keyboard.press('Escape').catch(() => {});
      await sleep(500);
      await page.click('[data-action="settings"], [data-action="close"]').catch(() => {});
      await sleep(300);
      await page.keyboard.press('Escape').catch(() => {});
      await sleep(400);
    }

    await page.click('[data-action="play"]').catch(() => {});
    await page.waitForFunction(() => window.__vf && window.__vf.ready(), { timeout: 300000 });
  // Capture-only: no aimed-block wireframe or hover outline in a frame.
  await page.evaluate(() => window.__vf.setSelectionVisible?.(false));
    await newWorld(page, String(SEED)).catch(() => {});
    await sleep(1500);

    // Trade: stand on the village site so the villagers publish.
    const { world, sample } = await openWorld(SEED);
    const site = world.spawnVillageSite(SEED, { sample: (x, z) => sample(x, z) });
    if (site) {
      const y = sample(site.x, site.z).height;
      await page.evaluate((q) => window.__vf.settle(Math.floor(q.x), Math.floor(q.z), 5), site);
      await page.evaluate((q) => window.__vf.teleport(q.x + 0.5, q.y + 1, q.z + 0.5), { x: site.x, y, z: site.z });
    }
    let villagers = [];
    const deadline = Date.now() + 12000;
    while (Date.now() < deadline && villagers.length === 0) {
      await sleep(500);
      villagers = await page.evaluate(() => (window.__vfVillagers ? window.__vfVillagers.list() : []));
    }
    say(`villagers ${size.name}: ${villagers.length}`);
    if (villagers.length > 0) {
      const villager = villagers[0];
      await page.evaluate((v) => window.__vf.teleport(v.x + 1.5, v.y, v.z + 1.5), villager);
      await page.evaluate((v) => window.__vf.aimAt(Math.floor(v.x), Math.floor(v.y) + 1, Math.floor(v.z)), villager);
      await sleep(300);
      let open = false;
      for (let attempt = 0; attempt < 8 && !open; attempt += 1) {
        open = await page.evaluate(() => window.__vf.talk());
        await sleep(300);
      }
      if (open) {
        await sleep(500);
        await page.screenshot({ path: join(outDir, `trade-${size.name}.png`) });
        say(`shot trade-${size.name}`);
        await page.evaluate(() => window.__vf.closePanel());
        await sleep(400);
      } else {
        say(`trade-${size.name}: the talk key opened no panel`);
      }
    }

    // Pause: the game's own Escape path, with no overlay on screen.
    const overlays = await page.evaluate(() => document.querySelectorAll('.vf-overlay').length);
    say(`overlays before pause ${size.name}: ${overlays}`);
    await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true })));
    await sleep(700);
    const paused = await page.evaluate(() => Boolean(document.querySelector('[data-action="resume"]')));
    if (paused) {
      await page.screenshot({ path: join(outDir, `pause-${size.name}.png`) });
      say(`shot pause-${size.name}`);
      await page.click('[data-action="resume"]').catch(() => {});
      await sleep(400);
    } else {
      const mode = await page.evaluate(() => ({ ready: Boolean(window.__vf.ready()), overlays: document.querySelectorAll('.vf-overlay').length }));
      say(`pause-${size.name}: no pause menu (${JSON.stringify(mode)})`);
    }
  }
} catch (error) {
  console.error(`[panels] failed: ${error?.message ?? error}`);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
