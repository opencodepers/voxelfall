/**
 * Crafting capture at 1280x800: the 2x2 screen with a stick shape, then the
 * 3x3 screen with a pickaxe shape and its result. Prints the recipe count and
 * whether the recipe list fits without scrolling.
 *
 * Usage: npm run build && node tools/capture/crafting.mjs
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const outDir = join(here, 'out');
const port = 4197;
const libs = process.env.VF_CHROME_LIBS ?? '/tmp/chrome-libs';

if (existsSync(libs)) {
  const arch = ['usr/lib/x86_64-linux-gnu', 'lib/x86_64-linux-gnu'].map((p) => join(libs, p));
  process.env.LD_LIBRARY_PATH = [...arch, process.env.LD_LIBRARY_PATH ?? ''].join(':');
  const fonts = join(here, 'fonts.conf');
  if (existsSync(fonts)) process.env.FONTCONFIG_FILE = fonts;
}

const puppeteer = (await import('puppeteer')).default;
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const server = spawn(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['vite', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
  { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] },
);

async function waitForServer() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/?debug=1`);
      if (response.ok) return;
    } catch {
      // not up yet
    }
    await sleep(200);
  }
  throw new Error('vite preview did not start');
}

const STACKS = [
  { itemId: 'block:planks', count: 32 },
  { itemId: 'stick', count: 16 },
  { itemId: 'coal', count: 8 },
  { itemId: 'block:stone', count: 32 },
  { itemId: 'block:timber', count: 4 },
  null,
  null,
  null,
  null,
];

const PICK_GRID = [
  { itemId: 'block:planks', count: 1 },
  { itemId: 'block:planks', count: 1 },
  { itemId: 'block:planks', count: 1 },
  null,
  { itemId: 'stick', count: 1 },
  null,
  null,
  { itemId: 'stick', count: 1 },
  null,
];

const STICK_GRID = [
  { itemId: 'block:planks', count: 1 },
  null,
  null,
  { itemId: 'block:planks', count: 1 },
];

await waitForServer();
const browser = await puppeteer.launch({
  headless: true,
  args: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--hide-scrollbars',
    '--mute-audio',
    '--ignore-gpu-blocklist',
    '--enable-unsafe-swiftshader',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--window-size=1280,800',
  ],
  defaultViewport: { width: 1280, height: 800, deviceScaleFactor: 1 },
});

try {
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.log(`[page:error] ${error.message}`));
  await page.goto(`http://127.0.0.1:${port}/?debug=1&quality=high`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => Boolean(window.__vf), { timeout: 60000 });
  await page.click('[data-action="play"]');
  await page.waitForFunction(() => window.__vf && window.__vf.ready(), { timeout: 180000 });
  // Capture-only: no aimed-block wireframe or hover outline in a frame.
  await page.evaluate(() => window.__vf.setSelectionVisible?.(false));
  await page.evaluate(() => window.__vf.setTime(10.5));
  await page.evaluate((stacks) => window.__vf.setInventory(stacks), STACKS);
  await sleep(800);

  // 2x2, no table: sticks from two planks.
  await page.evaluate(() => window.__vf.openInventory(true, 2));
  await sleep(400);
  await page.evaluate((grid) => window.__vf.setCrafting(grid), STICK_GRID);
  await sleep(300);
  const small = await page.evaluate(() => {
    const result = document.querySelector('.vf-craft__result');
    const head = document.querySelector('.vf-craft__head span + span');
    return { title: result?.getAttribute('title'), size: head?.textContent, cells: document.querySelectorAll('.vf-craft__cell').length };
  });
  console.log(`[craft] 2x2 ${small.size} | ${small.cells} cells | result ${small.title}`);
  await page.screenshot({ path: join(outDir, '70-craft-2x2.png') });
  console.log('[craft] 70-craft-2x2.png');

  // 3x3 from a table: the full pickaxe shape.
  await page.evaluate(() => window.__vf.openInventory(true, 3));
  await sleep(400);
  await page.evaluate((grid) => window.__vf.setCrafting(grid), PICK_GRID);
  await sleep(300);
  const big = await page.evaluate(() => {
    const result = document.querySelector('.vf-craft__result');
    const head = document.querySelector('.vf-craft__head span + span');
    const list = document.querySelector('.vf-recipes__list');
    const panel = document.querySelector('.vf-panel--inventory')?.getBoundingClientRect();
    const recipes = document.querySelectorAll('.vf-recipes__row');
    const locked = document.querySelectorAll('.vf-recipes__row.is-locked');
    const held = document.querySelector('.vf-hud__held');
    return {
      title: result?.getAttribute('title'),
      size: head?.textContent,
      cells: document.querySelectorAll('.vf-craft__cell').length,
      recipes: recipes.length,
      ready: recipes.length - locked.length,
      listOverflow: list ? list.scrollHeight - list.clientHeight : -1,
      panel: panel ? [Math.round(panel.y), Math.round(panel.height), Math.round(panel.bottom)] : null,
      heldHidden: held?.hasAttribute('hidden'),
    };
  });
  console.log(
    `[craft] 3x3 ${big.size} | ${big.cells} cells | result ${big.title} | ${big.recipes} recipes (${big.ready} ready) | list overflow ${big.listOverflow}px | panel ${JSON.stringify(big.panel)} | held hidden ${big.heldHidden}`,
  );
  await page.screenshot({ path: join(outDir, '71-craft-3x3.png') });
  console.log('[craft] 71-craft-3x3.png');

  // Click the result once and confirm the inventory gained the tool.
  const before = await page.evaluate(() => window.__vf.inventorySummary());
  await page.evaluate(() => document.querySelector('.vf-craft__result')?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
  await sleep(200);
  const after = await page.evaluate(() => {
    const cells = [...document.querySelectorAll('.vf-craft__cell')];
    return {
      summary: window.__vf.inventorySummary(),
      cells: cells.map((cell) => cell.getAttribute('title')).slice(0, 3),
      slots: window.__vf.inventorySlots(),
    };
  });
  console.log(
    `[craft] result click: stacks ${before.filled} -> ${after.summary.filled} | grid cells ${JSON.stringify(after.cells)} | pick in slot 0…8 ${after.slots.slice(0, 9).includes('wood_pick')}`,
  );
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
