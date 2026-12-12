/**
 * Recipe list proof: the inventory and crafting panels at 1280x720 and
 * 390x844, with the list's box, scroll height and last row measured.
 *
 * Usage: npm run build && node tools/capture/recipes.mjs
 */

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';
import { launchBrowser, newWorld, openGame, sleep, startServer } from '../playthrough/harness.mjs';

const SEED = 36657;
const port = 4194;
const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(resolve(here, '../..'), 'docs/frames/screens');
mkdirSync(outDir, { recursive: true });
const say = (text) => console.log(`[recipes] ${text}`);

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
  const spawn = await page.evaluate(() => window.__vf.spawn());
  await page.evaluate((q) => window.__vf.settle(Math.floor(q.x), Math.floor(q.z), 3), spawn);

  for (const size of [
    { name: '1280', width: 1280, height: 720 },
    { name: '844', width: 390, height: 844 },
  ]) {
    await page.setViewport({ width: size.width, height: size.height, deviceScaleFactor: 1 });
    await sleep(600);
    await page.evaluate(() =>
      window.__vf.setInventory([
        { itemId: 'block:timber', count: 12 },
        { itemId: 'block:planks', count: 20 },
        { itemId: 'stick', count: 8 },
        { itemId: 'wood_pick', count: 1 },
      ]),
    );
    await page.evaluate(() => window.__vf.openInventory(true, 3));
    await sleep(600);
    await page.screenshot({ path: join(outDir, `inventory-${size.name}.png`) });

    const report = await page.evaluate(() => {
      const panel = document.querySelector('.vf-panel--inventory');
      const list = document.querySelector('.vf-recipes__list');
      const rows = list ? [...list.querySelectorAll('.vf-recipes__row')] : [];
      const last = rows[rows.length - 1] ?? null;
      const box = (element) => {
        if (!element) return null;
        const rect = element.getBoundingClientRect();
        return {
          top: Math.round(rect.top),
          bottom: Math.round(rect.bottom),
          height: Math.round(rect.height),
          width: Math.round(rect.width),
        };
      };
      const listRect = list ? list.getBoundingClientRect() : null;
      const lastRect = last ? last.getBoundingClientRect() : null;
      return {
        viewport: [window.innerWidth, window.innerHeight],
        panel: box(panel),
        list: box(list),
        listClient: list ? list.clientHeight : null,
        listScroll: list ? list.scrollHeight : null,
        rows: rows.length,
        rowHeight: rows.length > 1 ? Math.round((rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().top) * 10) / 10 : null,
        last: box(last),
        // The row at the bottom edge of the box must be whole: no half row.
        lastVisibleFully: Boolean(
          listRect &&
            rows.every((row) => {
              const rect = row.getBoundingClientRect();
              const inside = rect.top >= listRect.top - 0.5;
              const cut = rect.top < listRect.bottom - 1 && rect.bottom > listRect.bottom + 0.5;
              return !inside || !cut;
            }),
        ),
        listInsidePanel: Boolean(listRect && panel && listRect.bottom <= panel.getBoundingClientRect().bottom),
      };
    });
    say(`${size.name} ${JSON.stringify(report)}`);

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
    await page.screenshot({ path: join(outDir, `crafting-${size.name}.png`) });
    await page.evaluate(() => window.__vf.openInventory(false));
    await sleep(300);
  }
} catch (error) {
  console.error(`[recipes] failed: ${error?.message ?? error}`);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
