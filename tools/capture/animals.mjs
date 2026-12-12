/**
 * Animal capture: a herd, a chicken near the village, and birds overhead.
 * Also prints the animal count, the update cost and the frame time with the
 * animals on and off.
 *
 * Usage: npm run build && node tools/capture/animals.mjs [seed] [preset]
 */

import { spawn } from 'node:child_process';
import { mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const outDir = join(here, 'out');
const port = 4194;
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
  await page.waitForFunction(() => Boolean(window.__vfAnimals), { timeout: 30000 });
  await page.evaluate(() => window.__vf.setTime(10.5));
  await sleep(2500);

  const grab = async (name) => {
    await page.screenshot({ path: join(outDir, `${name}.png`) });
    console.log(`[animals] ${name}.png`);
  };
  const frameMs = async () => {
    const values = [];
    for (let index = 0; index < 4; index += 1) {
      await sleep(400);
      values.push(await page.evaluate(() => window.__vf.perf().frameMs));
    }
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  };

  const stats = await page.evaluate(() => ({
    count: window.__vfAnimals.count,
    updateMs: window.__vfAnimals.updateMs,
    list: window.__vfAnimals.list(),
  }));
  const withAnimals = await frameMs();
  await page.evaluate(() => window.__vfAnimals.setEnabled(false));
  await sleep(1200);
  const withoutAnimals = await frameMs();
  await page.evaluate(() => window.__vfAnimals.setEnabled(true));
  await sleep(1200);

  const stand = async (eye, aim) => {
    await page.evaluate((p) => window.__vf.teleport(p.x, p.y, p.z), eye);
    await page.evaluate((a) => window.__vf.look(a.yaw, a.pitch), aim);
    await sleep(2500);
  };

  const herd = stats.list.find((animal) => animal.kind === 'cow' || animal.kind === 'sheep');
  if (herd) {
    const eye = { x: herd.x + 7, y: herd.y + 2.4, z: herd.z + 7 };
    await stand(eye, lookAt(eye, { x: herd.x, y: herd.y + 0.8, z: herd.z }));
    await grab('40-herd');
  }

  const spawn = await page.evaluate(() => window.__vf.spawn());
  const chicken = stats.list.find((animal) => animal.kind === 'chicken');
  if (chicken) {
    // Stand on the spawn side, so the village sits behind the chicken.
    const vx = -Math.sin(spawn.yaw);
    const vz = -Math.cos(spawn.yaw);
    const eye = { x: chicken.x - vx * 5, y: chicken.y + 1.8, z: chicken.z - vz * 5 };
    await stand(eye, lookAt(eye, { x: chicken.x, y: chicken.y + 0.5, z: chicken.z }));
    await grab('41-chicken');
  }

  const bird = stats.list.find((animal) => animal.kind === 'bird');
  if (bird) {
    const eye = { x: bird.x + 9, y: bird.y - 4, z: bird.z + 9 };
    await stand(eye, lookAt(eye, bird));
    await grab('42-birds');
  }

  console.log(
    `[animals] count ${stats.count} | update ${stats.updateMs.toFixed(2)} ms | ` +
      `frame ${withAnimals.toFixed(1)} ms with, ${withoutAnimals.toFixed(1)} ms without`,
  );
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
