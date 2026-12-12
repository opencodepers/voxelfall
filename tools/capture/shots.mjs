/**
 * Fixed-quality capture: spawn, river and cliff frames.
 *
 * Every frame is taken at one preset with the adaptive stepper off, so the
 * picture is the real look and not the software renderer's fallback. The game
 * builds the whole ring on a loading screen, so ready() means the ring is built.
 *
 * Spots come from tools/check/find-spots.mjs, written once to spots.json, so
 * the harness never scans the world.
 *
 * Usage: npm run build && node tools/capture/shots.mjs [seed] [preset]
 */

import { spawn } from 'node:child_process';
import { mkdirSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const outDir = join(here, 'out');
const port = 4184;
const seed = process.argv[2] ?? '36657';
const preset = process.argv[3] ?? 'high';
const libs = process.env.VF_CHROME_LIBS ?? '/tmp/chrome-libs';
const spotsPath = join(here, 'spots.json');
const spots = existsSync(spotsPath) ? JSON.parse(readFileSync(spotsPath, 'utf8')) : null;

/** Chunks in a full ring at this radius, using the manager's own test. */
const RADIUS = { potato: 4, low: 7, high: 12, ultra: 14 }[preset] ?? 12;
let ring = 0;
for (let dx = -RADIUS; dx <= RADIUS; dx += 1) {
  for (let dz = -RADIUS; dz <= RADIUS; dz += 1) {
    if (dx * dx + dz * dz <= RADIUS * RADIUS + RADIUS) ring += 1;
  }
}
console.log(`[shots] preset ${preset} radius ${RADIUS} target ${ring} chunks`);

if (existsSync(libs)) {
  const arch = ['usr/lib/x86_64-linux-gnu', 'lib/x86_64-linux-gnu'].map((p) => join(libs, p));
  process.env.LD_LIBRARY_PATH = [...arch, process.env.LD_LIBRARY_PATH ?? ''].join(':');
  const fonts = join(libs, 'etc/fonts');
  if (existsSync(fonts)) process.env.FONTCONFIG_PATH = fonts;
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

function lookAt(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
}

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
    '--window-size=960,540',
  ],
  // Small and at ratio 1: the look does not need more, and software frames stay cheap.
  defaultViewport: { width: 960, height: 540, deviceScaleFactor: 1 },
});

try {
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.log(`[page:error] ${error.message}`));
  await page.goto(`http://127.0.0.1:${port}/?debug=1&quality=${preset}`, {
    waitUntil: 'load',
    timeout: 60000,
  });
  await page.waitForFunction(() => Boolean(window.__vf), { timeout: 60000 });
  const input = await page.$('[data-seed]');
  if (input) {
    await input.click({ clickCount: 3 });
    await input.type(String(seed));
  }
  // The game has a load phase: ready() means the whole ring is built.
  const fillStart = Date.now();
  await page.click('[data-action="play"]');
  await page.waitForFunction(() => window.__vf && window.__vf.ready(), { timeout: 180000 });
  // Capture-only: no aimed-block wireframe or hover outline in a frame.
  await page.evaluate(() => window.__vf.setSelectionVisible?.(false));
  const fillSeconds = (Date.now() - fillStart) / 1000;
  const loaded = await page.evaluate(() => window.__vf.info());
  console.log(
    `[shots] ring ${ring} built in ${fillSeconds.toFixed(1)}s | loaded ${loaded.loaded} | visible ${loaded.chunks}`,
  );

  await page.evaluate(() => window.__vf.setTime(9.5));
  await sleep(2000);
  const info = await page.evaluate(() => window.__vf.info());
  console.log(`[shots] spawn ${JSON.stringify(info)}`);
  const grab = async (name) => {
    await page.screenshot({ path: join(outDir, `${name}.png`) });
    console.log(`[shots] ${name}.png`);
  };
  await grab('10-spawn-high');
  const home = await page.evaluate(() => window.__vf.info());

  const surfaceAt = (x, z) => page.evaluate((p) => window.__vf.surface(p.x, p.z), { x, z });
  const stand = async (eye, aim) => {
    await page.evaluate((p) => {
      window.__vf.teleport(p.x, p.y, p.z);
      window.__vf.look(0, 0);
    }, eye);
    await page.evaluate((a) => window.__vf.look(a.yaw, a.pitch), aim);
    await sleep(4000);
  };

  // River: bank 25 blocks back along the channel, 12 up, looking along the water.
  const river = spots?.river;
  if (river) {
    const along = { x: river.alongX ?? 1, z: river.alongZ ?? 0 };
    let eye = null;
    for (const sign of [1, -1]) {
      for (let back = 25; back <= 40 && !eye; back += 5) {
        const x = Math.round(river.x + along.x * back * sign);
        const z = Math.round(river.z + along.z * back * sign);
        const surface = await surfaceAt(x, z);
        if (surface >= 28) eye = { x, z, y: surface + 12 };
      }
      if (eye) break;
    }
    if (eye) {
      await stand(eye, lookAt(eye, { x: river.x, y: 26.5, z: river.z }));
      await grab('11-river');
    } else {
      console.log('[shots] no dry bank along the channel');
    }
  }

  // Cliff: stand on the low ground outside the face, a few blocks further back.
  const cliff = spots?.cliff;
  if (cliff && cliff.lowX !== undefined) {
    const outX = Math.sign(cliff.lowX - cliff.x) || 0;
    const outZ = Math.sign(cliff.lowZ - cliff.z) || 1;
    const x = Math.round(cliff.lowX + outX * 10);
    const z = Math.round(cliff.lowZ + outZ * 10);
    const ground = await surfaceAt(x, z);
    const eye = { x, z, y: Math.max(ground, cliff.lowY) + 2.5 };
    console.log(`[shots] cliff ${cliff.x},${cliff.z} step ${cliff.step} eye ${x},${eye.y.toFixed(0)},${z}`);
    await stand(eye, lookAt(eye, { x: cliff.x, y: cliff.lowY + cliff.step / 2, z: cliff.z }));
    await grab('13-cliff');
  }

  // The sky at four hours from the spawn shelf, plus the sun and moon discs.
  const skyShots = [
    ['20-morning', 6.8, home.yaw, 0.16],
    ['21-noon', 12, home.yaw, 0.16],
    ['22-dusk', 17.5, home.yaw, 0.16],
    ['23-night', 22, home.yaw, 0.16],
    ['22b-dusk-sun', 17.5, 1.9, 0.13],
    ['23b-night-moon', 22, -0.98, 0.7],
  ];
  await page.evaluate((p) => window.__vf.teleport(p.x, p.y, p.z), home);
  for (const [name, hour, yaw, pitch] of skyShots) {
    await page.evaluate((h, y, p) => {
      window.__vf.setTime(h);
      window.__vf.look(y, p);
    }, hour, yaw, pitch);
    await sleep(2500);
    await grab(name);
  }
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
