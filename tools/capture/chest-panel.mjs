/**
 * Chest panel capture: a real screenshot of the panel with a full chest, at a
 * desktop width and a phone width, plus the layout numbers read from the DOM.
 *
 * Usage: npm run build && node tools/capture/chest-panel.mjs
 */

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';
import { launchBrowser, newWorld, openGame, sleep, startServer } from '../playthrough/harness.mjs';

const SEED = 36657;
const port = 4196;
const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(resolve(here, '../..'), 'docs/frames');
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

const say = (text) => console.log(`[chest-panel] ${text}`);

/** Read the layout numbers the eye is looking at. */
async function layout(page, label) {
  return page.evaluate((tag) => {
    const pick = (selector) => document.querySelector(selector);
    const rect = (element) => {
      if (!element) return null;
      const box = element.getBoundingClientRect();
      return { x: box.x, y: box.y, w: box.width, h: box.height };
    };
    const fonts = (element) => (element ? getComputedStyle(element).fontSize : null);
    const panel = pick('.vf-chest .vf-panel');
    const grid = pick('.vf-chest [data-chest-grid]');
    const bar = pick('.vf-chest [data-chest-hotbar]');
    const cell = pick('.vf-chest [data-chest-grid] [data-chest-slot="0"]');
    const title = pick('.vf-chest .vf-panel__title');
    const hint = pick('.vf-chest .vf-panel__hint') ?? pick('.vf-chest .vf-setting__hint');
    const note = pick('.vf-chest .vf-inv__hint');
    const count = pick('.vf-chest .vf-inv__count');
    const icon = pick('.vf-chest [data-chest-grid] [data-chest-slot="0"] img');
    const gridStyle = grid ? getComputedStyle(grid) : null;
    const cellStyle = cell ? getComputedStyle(cell) : null;
    const iconStyle = icon ? getComputedStyle(icon) : null;
    const body = pick('.vf-chest .vf-panel__body');
    return {
      viewport: { w: window.innerWidth, h: window.innerHeight },
      tag,
      panel: rect(panel),
      grid: rect(grid),
      hotbar: rect(bar),
      cell: rect(cell),
      icon: rect(icon),
      title: { rect: rect(title), font: fonts(title) },
      subtitle: { rect: rect(hint), font: fonts(hint) },
      hint: { rect: rect(note), font: fonts(note) },
      count: { rect: rect(count), font: fonts(count) },
      gridGap: gridStyle ? gridStyle.gap : null,
      gridColumns: gridStyle ? gridStyle.gridTemplateColumns : null,
      cellBorder: cellStyle ? cellStyle.borderWidth : null,
      iconSize: iconStyle ? `${iconStyle.width} x ${iconStyle.height}` : null,
      bodyScroll: body ? { scrollH: body.scrollHeight, clientH: body.clientHeight } : null,
      panelOverflow: panel ? { scrollW: panel.scrollWidth, clientW: panel.clientWidth } : null,
      documentWidth: { scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth },
    };
  }, label);
}

const server = await startServer(port);
const browser = await launchBrowser(puppeteer);
try {
  const page = await openGame(browser, port, 'debug=1&quality=high');
  // Capture-only: no aimed-block wireframe or hover outline in a frame.
  await page.evaluate(() => window.__vf.setSelectionVisible?.(false));
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  // This VM has no system fonts, so text would be invisible. Load one test font
  // from disk for the shot; the game's own font stack is unchanged.
  const fontPath = join(homedir(), '.fonts/Roboto.ttf');
  if (existsSync(fontPath)) {
    const base64 = readFileSync(fontPath).toString('base64');
    await page.addStyleTag({
      content: `@font-face{font-family:"VF Test";src:url(data:font/ttf;base64,${base64}) format('truetype')}*{font-family:"VF Test",sans-serif !important}`,
    });
  } else {
    say('no test font on disk: text will not render in this VM');
  }
  await newWorld(page, String(SEED));
  await sleep(1200);

  const spawn = await page.evaluate(() => window.__vf.spawn());
  await page.evaluate((q) => window.__vf.settle(Math.floor(q.x), Math.floor(q.z), 2), spawn);
  await page.evaluate((q) => window.__vf.teleport(q.x + 2, q.y + 1, q.z + 2), spawn);
  await sleep(400);

  // Place one chest on the cleared glade.
  await page.evaluate(() => window.__vf.setInventory([{ itemId: 'block:chest', count: 1 }]));
  await page.evaluate(() => window.__vf.select(0));
  const info = await page.evaluate(() => window.__vf.info());
  await page.evaluate(
    (p) => window.__vf.aimAt(Math.floor(p.x), Math.floor(p.y) - 1, Math.floor(p.z) + 1),
    info,
  );
  await sleep(300);
  await page.evaluate(() => window.__vf.place());
  await sleep(600);
  const cells = await page.evaluate(
    (p) => window.__vf.findBlocks(['chest'], Math.floor(p.x), Math.floor(p.z), 4),
    info,
  );
  if (cells.length === 0) throw new Error('no chest placed');
  const chest = cells[0];
  say(`chest at ${chest.x},${chest.y},${chest.z}`);

  // Fill the chest: 27 stacks, one per slot.
  // 27 stacks, one per chest slot: cycle the ids so duplicates stay separate.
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
  });
  await sleep(300);
  await page.evaluate(() => window.__vf.closePanel());
  await sleep(200);
  await page.evaluate((c) => window.__vf.openChest(c.x, c.y, c.z), chest);
  await sleep(400);
  const contents = await page.evaluate((c) => window.__vf.chestAt(c.x, c.y, c.z), chest);
  say(`chest holds ${contents.filter((slot) => slot !== null).length} of 27 slots`);

  await page.evaluate(() => document.fonts.ready);
  const text = await page.evaluate(() => {
    const out = [];
    for (const element of document.querySelectorAll('.vf-chest *')) {
      const label = (element.textContent ?? '').trim();
      if (!label || element.children.length > 0) continue;
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      out.push({
        tag: element.tagName.toLowerCase(),
        text: label.slice(0, 24),
        rect: [Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height)],
        color: style.color,
        opacity: style.opacity,
        visible: style.visibility,
        font: style.fontSize,
      });
    }
    return out.slice(0, 10);
  });
  say(`text nodes: ${JSON.stringify(text)}`);

  const desktop = join(outDir, 'chest-1280.png');
  await page.screenshot({ path: desktop });
  const before = await layout(page, 'desktop');
  say(`desktop 1280x720 | primary ${JSON.stringify(before)}`);

  // One click on the first chest slot takes one item back to the hotbar.
  await page.click('.vf-chest [data-chest-grid] [data-chest-slot="0"]');
  await sleep(300);
  const moved = join(outDir, 'chest-1280-moved.png');
  await page.screenshot({ path: moved });
  const movedContents = await page.evaluate((c) => window.__vf.chestAt(c.x, c.y, c.z), chest);
  say(`after one click: slot 0 ${JSON.stringify(movedContents[0])}`);

  // The same panel on a phone.
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await sleep(600);
  await page.evaluate(() => document.fonts.ready);
  const phone = join(outDir, 'chest-844.png');
  await page.screenshot({ path: phone });
  const narrow = await layout(page, 'phone');
  say(`phone 390x844 | primary ${JSON.stringify(narrow)}`);
  say(`frames: ${desktop} | ${moved} | ${phone}`);
} catch (error) {
  const stack = String(error?.stack ?? '').split('\n').slice(0, 12).join('\n');
  console.error(`[chest-panel] failed: ${error?.message ?? error}\n${stack}`);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
