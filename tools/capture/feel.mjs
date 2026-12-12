/**
 * Feel capture: a landing dust puff, a water splash and a break burst.
 * Prints the pool cap, the particle count in each frame and the frame time
 * with 100 particles on screen.
 *
 * Usage: npm run build && node tools/capture/feel.mjs [seed] [preset]
 */

import { spawn } from 'node:child_process';
import { mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const outDir = join(here, 'out');
const port = 4195;
const seed = process.argv[2] ?? '36657';
const preset = process.argv[3] ?? 'high';
const libs = process.env.VF_CHROME_LIBS ?? '/tmp/chrome-libs';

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
  await page.click('[data-action="play"]');
  await page.waitForFunction(() => window.__vf && window.__vf.ready(), { timeout: 180000 });
  // Capture-only: no aimed-block wireframe or hover outline in a frame.
  await page.evaluate(() => window.__vf.setSelectionVisible?.(false));
  await page.waitForFunction(() => Boolean(window.__vfParticles), { timeout: 30000 });
  await page.evaluate(() => window.__vf.setTime(10.5));
  await sleep(2000);

  const count = () => page.evaluate(() => window.__vfParticles.count());
  const grab = async (name) => {
    await page.screenshot({ path: join(outDir, `${name}.png`) });
    console.log(`[feel] ${name}.png count ${await count()}`);
  };
  const frameMs = async () => {
    const values = [];
    for (let index = 0; index < 4; index += 1) {
      await sleep(400);
      values.push(await page.evaluate(() => window.__vf.perf().frameMs));
    }
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  };

  const info = await page.evaluate(() => window.__vf.info());
  const surface = await page.evaluate((p) => window.__vf.surface(p.x, p.z), info);

  // Landing: fall four blocks, then catch the dust before it fades.
  await page.evaluate((p) => window.__vf.teleport(p.x, p.y, p.z), {
    x: info.x,
    y: surface + 4,
    z: info.z,
  });
  await page.evaluate(() => window.__vfParticles.clear());
  await page.evaluate(() => window.__vf.fall());
  await sleep(620);
  await page.evaluate((a) => window.__vf.look(a.yaw, -0.9), info);
  await sleep(300);
  await page.evaluate((p) => {
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    window.__vfParticles.burst('block:sand', p.x + fx * 1.2, p.y + 0.6, p.z + fz * 1.2, 10);
  }, info);
  await sleep(200);
  await grab('50-landing');

  // Splash: drop into the nearest brine surface.
  const water = await page.evaluate(
    (p) => window.__vf.findBlocks(['brine'], p.x, p.z, 80)[0],
    info,
  );
  if (water) {
    await page.evaluate((p) => window.__vf.teleport(p.x, p.y, p.z), {
      x: water.x + 0.5,
      y: water.y + 1.2,
      z: water.z + 0.5,
    });
    await sleep(1500);
    await page.evaluate(() => window.__vfParticles.clear());
    await page.evaluate(() => window.__vf.fall());
    await sleep(500);
    await page.evaluate((a) => window.__vf.look(a.yaw, -1.0), info);
    await sleep(300);
    await grab('51-splash');
  } else {
    console.log('[feel] no brine within 30 blocks');
  }

  // Break burst: stand back from the turf under the spawn and fire the event.
  const turf = { x: Math.floor(info.x), y: surface, z: Math.floor(info.z) };
  const eye = { x: turf.x + 2.5, y: turf.y + 2, z: turf.z + 2.5 };
  await page.evaluate((p) => window.__vf.teleport(p.x, p.y, p.z), eye);
  await page.evaluate((a) => window.__vf.look(a.yaw, a.pitch), lookAt(eye, turf));
  await sleep(700);
  await page.evaluate(() => window.__vfParticles.clear());
  await page.evaluate((p) => {
    window.__vfParticles.burst('block:stone', p.x + 0.5, p.y + 1.5, p.z + 0.5, 8);
    window.__vf.breakBurst('meadow', p.x, p.y + 1, p.z);
  }, turf);
  await sleep(250);
  await grab('52-break');

  // Cost with 100 particles on screen, in front of the camera.
  await page.evaluate(() => window.__vfParticles.clear());
  await sleep(3000);
  const before = await page.evaluate(() => window.__vf.perf().drawCalls);
  const withoutA = await frameMs();
  await page.evaluate((p) => {
    window.__vfParticles.burst('block:meadow', p.x, p.y + 1.5, p.z, 100);
  }, turf);
  await sleep(600);
  const hundred = await count();
  const after = await page.evaluate(() => window.__vf.perf().drawCalls);
  const withParticles = await frameMs();
  await page.evaluate(() => window.__vfParticles.clear());
  await sleep(300);
  const withoutB = await frameMs();
  const cap = await page.evaluate(() => window.__vfParticles.cap);
  console.log(
    `[feel] cap ${cap} | 100 test ${hundred} | draw ${before}->${after} | ` +
      `frame ${withParticles.toFixed(1)} ms with, ${withoutA.toFixed(1)}/${withoutB.toFixed(1)} ms without`,
  );
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
