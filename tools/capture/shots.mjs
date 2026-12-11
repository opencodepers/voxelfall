/**
 * Fixed-quality capture: spawn and river frames.
 *
 * Every frame is taken at one preset with the adaptive stepper off, so the
 * picture is the real look and not the software renderer's fallback. The game
 * builds the whole ring on a loading screen, so ready() means the ring is built.
 *
 * Usage: npm run build && node tools/capture/shots.mjs [seed] [preset]
 *        node tools/capture/shots.mjs 36657 high
 */

import { spawn } from 'node:child_process';
import { mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const outDir = join(here, 'out');
const port = 4174;
const seed = process.argv[2] ?? '36657';
const preset = process.argv[3] ?? 'high';
const libs = process.env.VF_CHROME_LIBS ?? '/tmp/chrome-libs';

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
  // The game now has a load phase: ready() means the whole ring is built.
  const fillStart = Date.now();
  await page.click('[data-action="play"]');
  await page.waitForFunction(() => window.__vf && window.__vf.ready(), { timeout: 180000 });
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

  const surfaceAt = (x, z) => page.evaluate((p) => window.__vf.surface(p.x, p.z), { x, z });

  // River: the densest water cell, then the channel direction from the water
  // around it, then a dry bank 25 blocks back along that direction.
  const water = await page.evaluate((sp) => window.__vf.findBlocks(['brine'], sp.x, sp.z, 90), info);
  const density = (hit) =>
    water.filter((o) => Math.abs(o.x - hit.x) <= 2 && Math.abs(o.z - hit.z) <= 2).length;
  // Keep the river away from the lake: the densest water is usually the lake.
  const cells = new Map();
  for (const hit of water) {
    const key = `${Math.round(hit.x / 32)},${Math.round(hit.z / 32)}`;
    const cell = cells.get(key) ?? { x: 0, z: 0, n: 0 };
    cell.x += hit.x;
    cell.z += hit.z;
    cell.n += 1;
    cells.set(key, cell);
  }
  const biggest = [...cells.values()].sort((a, b) => b.n - a.n)[0];
  const lake = biggest ? { x: biggest.x / biggest.n, z: biggest.z / biggest.n } : null;
  const away = lake ? water.filter((hit) => Math.hypot(hit.x - lake.x, hit.z - lake.z) > 70) : water;
  const centre = away.reduce((best, hit) => (density(hit) > density(best) ? hit : best), away[0]);
  if (centre) {
    const near = water.filter((o) => Math.hypot(o.x - centre.x, o.z - centre.z) <= 14);
    const sum = near.reduce((acc, o) => ({ x: acc.x + o.x - centre.x, z: acc.z + o.z - centre.z }), { x: 0, z: 0 });
    const length = Math.hypot(sum.x, sum.z) || 1;
    const along = { x: sum.x / length, z: sum.z / length };
    console.log(`[shots] river centre ${centre.x},${centre.z} along ${along.x.toFixed(2)},${along.z.toFixed(2)}`);

    let eye = null;
    for (const sign of [1, -1]) {
      for (let back = 25; back <= 40 && !eye; back += 5) {
        const x = Math.round(centre.x + along.x * back * sign);
        const z = Math.round(centre.z + along.z * back * sign);
        const surface = await surfaceAt(x, z);
        if (surface >= 28) eye = { x, z, y: surface + 12 };
      }
      if (eye) break;
    }
    if (eye) {
      await page.evaluate((p) => {
        window.__vf.teleport(p.x, p.y, p.z);
        window.__vf.look(0, 0);
      }, eye);
      const aim = lookAt(eye, { x: centre.x, y: 26.5, z: centre.z });
      await page.evaluate((a) => window.__vf.look(a.yaw, a.pitch), aim);
      await sleep(4000);
      await grab('11-river');
    } else {
      console.log('[shots] no dry bank along the channel');
    }
  }
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
