/**
 * Shared harness for the cold-start play-through and the save/reload check.
 *
 * It serves the built game with vite preview, launches a headless browser with
 * the same flags the capture tools use, and gives each step a state dump and a
 * screenshot. FPS from the software renderer is never a pass condition.
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const root = resolve(here, '../..');
export const shotsDir = join(root, 'shots/playthrough');

const libs = process.env.VF_CHROME_LIBS ?? '/tmp/chrome-libs';
if (existsSync(libs)) {
  const arch = ['usr/lib/x86_64-linux-gnu', 'lib/x86_64-linux-gnu'].map((p) => join(libs, p));
  process.env.LD_LIBRARY_PATH = [...arch, process.env.LD_LIBRARY_PATH ?? ''].join(':');
  const fonts = join(libs, 'etc/fonts');
  if (existsSync(fonts)) process.env.FONTCONFIG_PATH = fonts;
}

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Start vite preview on a port and wait until it answers. */
export async function startServer(port) {
  const server = spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['vite', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  for (let attempt = 0; attempt < 150; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/?debug=1`);
      if (response.ok) return server;
    } catch {
      // not up yet
    }
    await sleep(200);
  }
  server.kill('SIGTERM');
  throw new Error('vite preview did not start');
}

/** Launch the headless browser. Swiftshader draws; its FPS is not a result. */
export async function launchBrowser(puppeteer) {
  return puppeteer.launch({
    // The shell build is the one installed here; the full chrome needs desktop libs.
    headless: 'shell',
    protocolTimeout: 600000,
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
      '--window-size=800,450',
    ],
    defaultViewport: { width: 800, height: 450, deviceScaleFactor: 1 },
  });
}

/** Open the game at the title screen with the debug hook installed. */
export async function openGame(browser, port, query = 'quality=potato') {
  const page = await browser.newPage();
  // A real desktop size: the 800x600 default let the menu footer cover the
  // play button in this VM, which has no system fonts.
  await page.setViewport({ width: 1280, height: 720 });
  page.on('pageerror', (error) => console.log(`[page:error] ${error.message}`));
  page.on('console', (message) => {
    const text = message.text();
    // Boot stages are console lines, not errors, so catch them by their tag.
    if (message.type() === 'error' || text.startsWith('[boot]')) {
      console.log(`[page:${message.type()}] ${text}`);
    }
  });
  await page.goto(`http://127.0.0.1:${port}/?debug=1&${query}`, {
    waitUntil: 'load',
    timeout: 60000,
  });
  await page.waitForFunction(() => Boolean(window.__vf), { timeout: 60000 });
  return page;
}

/** Start a new world from the title screen and wait for the full ring. */
export async function newWorld(page, seed = '36657') {
  // Set the field outright: a triple click does not select the prefilled text,
  // so typing appends and the world runs a longer seed than the generator.
  await page.$eval(
    '[data-seed]',
    (element, value) => {
      const input = element;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    },
    String(seed),
  );
  await page.click('[data-action="play"]');
  await page.waitForFunction(() => window.__vf && window.__vf.ready(), { timeout: 240000 });
  const running = await page.evaluate(() => window.__vf.seed());
  if (String(running) !== String(seed)) {
    throw new Error(`world seed ${running} is running, but the generator was asked for ${seed}`);
  }
}

/** Let the frame loop run a number of animation frames. */
export async function frames(page, count = 2) {
  await page.evaluate(
    (n) =>
      new Promise((done) => {
        let left = n;
        const tick = () => {
          left -= 1;
          if (left <= 0) done(true);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    count,
  );
}

/** The state line printed for every step: camera, aim and target. */
export async function readState(page) {
  return page.evaluate(() => ({
    info: window.__vf.info(),
    locked: window.__vf.locked(),
    mode: window.__vf.mode(),
    target: window.__vf.target(),
    held: window.__vf.inventorySlots().slice(0, 9),
    summary: window.__vf.inventorySummary(),
  }));
}

export function formatState(label, state) {
  const info = state.info;
  const t = state.target;
  const aim = t ? `yaw ${t.yaw.toFixed(3)} pitch ${t.pitch.toFixed(3)}` : 'no target';
  const dir = t
    ? `dir ${[t.direction.x, t.direction.y, t.direction.z].map((v) => v.toFixed(2)).join(',')}`
    : '';
  const stored = t?.stored
    ? `stored ${JSON.stringify(t.stored.block)} d ${t.stored.distance.toFixed(2)}`
    : 'stored null';
  const fresh = t?.fresh ? `fresh ${JSON.stringify(t.fresh.block)} d ${t.fresh.distance.toFixed(2)}` : 'fresh null';
  return `[${label}] pos ${info.x.toFixed(2)},${info.y.toFixed(2)},${info.z.toFixed(2)} mode ${state.mode} lock ${state.locked} | ${aim} ${dir} | ${stored} | ${fresh} | inside ${t?.inside ?? false} | held ${JSON.stringify(state.held)}`;
}

/** Take one frame for a step and print its state. */
export async function shot(page, label, name) {
  const state = await readState(page);
  console.log(formatState(label, state));
  mkdirSync(shotsDir, { recursive: true });
  await page.screenshot({ path: join(shotsDir, `${name}.png`) });
  return state;
}

/**
 * Hold the real mine input and poll the block until it is gone. Software
 * rendering can drop the frame loop well below one frame per game tick, so a
 * fixed hold is not enough: the progress needs live frames.
 */
export async function mineUntilGone(page, block, tries = 40) {
  await page.evaluate(() => window.__vf.setMining(true));
  try {
    for (let attempt = 0; attempt < tries; attempt += 1) {
      await sleep(250);
      const left = await page.evaluate((q) => window.__vf.blockAt(q.x, q.y, q.z), block);
      if (left === null) return true;
    }
    return false;
  } finally {
    await page.evaluate(() => window.__vf.setMining(false));
  }
}

export async function assert(page, condition, message) {
  if (condition) return;
  const state = await readState(page).catch(() => null);
  if (state) console.log(formatState('FAIL', state));
  throw new Error(`Play-through failed: ${message}`);
}
