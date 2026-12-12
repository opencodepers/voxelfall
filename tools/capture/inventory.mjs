/**
 * Inventory capture at 1280x800: the closed hotbar with 15 stacks, then the
 * open inventory with the same stacks. Prints the slot and item-kind counts.
 *
 * Usage: npm run build && node tools/capture/inventory.mjs [seed]
 */

import { spawn } from 'node:child_process';
import { mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const outDir = join(here, 'out');
const port = 4196;
const seed = process.argv[2] ?? '36657';
const libs = process.env.VF_CHROME_LIBS ?? '/tmp/chrome-libs';

if (existsSync(libs)) {
  const arch = ['usr/lib/x86_64-linux-gnu', 'lib/x86_64-linux-gnu'].map((p) => join(libs, p));
  process.env.LD_LIBRARY_PATH = [...arch, process.env.LD_LIBRARY_PATH ?? ''].join(':');
  const fonts = join(here, 'fonts.conf');
  if (existsSync(fonts)) process.env.FONTCONFIG_FILE = fonts;
}

const puppeteer = (await import('puppeteer')).default;
mkdirSync(outDir, { recursive: true });

const server = spawn(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['vite', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
  { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] },
);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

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

// Four hotbar stacks and eleven backpack stacks: 15 stacks in 36 slots.
const STACKS = [
  { itemId: 'wood_pick', count: 1 },
  { itemId: 'stone_axe', count: 1 },
  { itemId: 'block:torch', count: 48 },
  { itemId: 'block:planks', count: 32 },
  null,
  null,
  null,
  null,
  null,
  { itemId: 'block:meadow', count: 64 },
  { itemId: 'block:stone', count: 56 },
  { itemId: 'block:dune', count: 24 },
  { itemId: 'block:timber', count: 16 },
  { itemId: 'block:glass', count: 12 },
  { itemId: 'block:glowshard', count: 7 },
  { itemId: 'block:wildflowers', count: 9 },
  { itemId: 'block:sandstone', count: 18 },
  { itemId: 'iron_blade', count: 1 },
  { itemId: 'stick', count: 40 },
  { itemId: 'coal', count: 27 },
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
  await page.goto(`http://127.0.0.1:${port}/?debug=1&quality=high`, {
    waitUntil: 'load',
    timeout: 60000,
  });
  await page.waitForFunction(() => Boolean(window.__vf), { timeout: 60000 });
  const input = await page.$('[data-seed]');
  if (input) {
    await input.click({ clickCount: 3 });
    await input.type(String(seed));
  }
  await page.click('[data-action="play"]');
  await page.waitForFunction(() => window.__vf && window.__vf.ready(), { timeout: 180000 });
  // Capture-only: no aimed-block wireframe or hover outline in a frame.
  await page.evaluate(() => window.__vf.setSelectionVisible?.(false));
  await page.evaluate(() => window.__vf.setTime(10.5));
  await page.evaluate((stacks) => window.__vf.setInventory(stacks), STACKS);
  await sleep(1200);

  const summary = await page.evaluate(() => window.__vf.inventorySummary());
  console.log(`[inventory] slots ${summary.slots} | stacks ${summary.filled} | kinds ${summary.kinds}`);

  await page.screenshot({ path: join(outDir, '60-hotbar.png') });
  console.log('[inventory] 60-hotbar.png');

  await page.evaluate(() => window.__vf.openInventory(true));
  await sleep(600);
  const layout = await page.evaluate(() => {
    const panel = document.querySelector('.vf-panel--inventory')?.getBoundingClientRect();
    const column = document.querySelector('.vf-crafting__column')?.getBoundingClientRect();
    return {
      panel: panel ? [Math.round(panel.y), Math.round(panel.height)] : null,
      column: column ? [Math.round(column.y), Math.round(column.height)] : null,
      css: [...document.styleSheets].map((sheet) => sheet.href?.split('/').pop()),
    };
  });
  console.log(`[inventory] layout ${JSON.stringify(layout)}`);
  await page.screenshot({ path: join(outDir, '61-inventory.png') });
  console.log('[inventory] 61-inventory.png');

  const open = await page.evaluate(() => window.__vf.openInventory(false));
  const after = await page.evaluate(() => window.__vf.inventorySummary());
  console.log(`[inventory] closed ${open === false} | kept ${after.filled} stacks`);

  // A slot change shows the item name for two seconds above the hotbar.
  await page.keyboard.press('2');
  await sleep(250);
  const toast = await page.evaluate(() => ({
    text: document.querySelector('.vf-hud__notice')?.textContent,
    visible: document.querySelector('.vf-hud__notice')?.classList.contains('is-visible'),
  }));
  console.log(`[inventory] name toast "${toast.text}" visible ${toast.visible}`);

  // Shift-click sends a stack to the backpack; pick and place move it back.
  await page.evaluate(() => window.__vf.openInventory(true));
  await sleep(250);
  await page.evaluate(() => {
    document
      .querySelector('.vf-inv__cell[data-slot="0"]')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
  });
  await sleep(150);
  const shifted = await page.evaluate(() => window.__vf.inventorySlots());
  await page.evaluate(() => {
    document.querySelector('.vf-inv__cell[data-slot="20"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    document.querySelector('.vf-inv__cell[data-slot="4"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await sleep(150);
  const placed = await page.evaluate(() => window.__vf.inventorySlots());
  console.log(
    `[inventory] shift moved ${shifted[20]} | place put ${placed[4]} in slot 5 | slot 1 ${placed[0]}`,
  );
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
