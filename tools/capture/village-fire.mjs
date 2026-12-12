/**
 * One frame: the plaza campfire at dusk, with the villager who keeps it, the
 * smoke and the warm motes. The camera stands on the plaza floor three blocks
 * from the fire and looks slightly down at the ember block, so the fire fills
 * the lower half of the frame.
 *
 * Usage: npm run build && node tools/capture/village-fire.mjs [seed] [preset]
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openWorld } from './rig.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const outDir = join(root, 'shots');
const port = 4187;
const seedArg = process.argv[2] ?? '36657';
const seed = Number(seedArg);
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

const { world, sample } = await openWorld(seed);
const site = world.spawnVillageSite(seed, { sample: (x, z) => sample(x, z) });
if (!site) throw new Error('no spawn village for this seed');
const plazaY = sample(site.x, site.z).height;
const fire = { x: site.x - 3, y: plazaY + 2, z: site.z + 3 };
// Stand south-east of the fire, on the plaza floor, two and a half blocks away.
const eye = { x: fire.x + 2.5, y: plazaY + 1, z: fire.z + 2.5 };
const aim = (() => {
  const dx = fire.x + 0.5 - eye.x;
  const dy = fire.y - eye.y;
  const dz = fire.z + 0.5 - eye.z;
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
})();
console.log(`[fire] site ${site.x},${site.z} | fire ${fire.x},${fire.y},${fire.z} | eye ${eye.x},${eye.z}`);

const server = spawn(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['vite', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
  { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] },
);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function waitForServer() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/?debug=1`)).ok) return;
    } catch {
      // not up yet
    }
    await sleep(200);
  }
  throw new Error('vite preview did not start');
}

await waitForServer();
const browser = await puppeteer.launch({
  headless: true,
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
    '--window-size=960,540',
  ],
  defaultViewport: { width: 960, height: 540, deviceScaleFactor: 1 },
});

try {
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.log(`[page:error] ${error.message}`));
  await page.goto(`http://127.0.0.1:${port}/?debug=1&quality=${preset}`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => Boolean(window.__vf), { timeout: 60000 });
  const input = await page.$('[data-seed]');
  if (input) {
    await input.click({ clickCount: 3 });
    await input.type(seedArg);
  }
  await page.click('[data-action="play"]');
  await page.waitForFunction(() => window.__vf && window.__vf.ready(), { timeout: 300000 });
  // Capture-only: no aimed-block wireframe or hover outline in a frame.
  await page.evaluate(() => window.__vf.setSelectionVisible?.(false));

  // Dusk: the birds have settled and the fire keeper has walked to the fire.
  await page.evaluate(() => window.__vf.setTime(19.6));
  await page.evaluate((p) => window.__vf.settle(Math.floor(p.x), Math.floor(p.z), 2), eye);
  await page.evaluate((p) => window.__vf.teleport(p.x, p.y, p.z), eye);
  await page.evaluate((a) => window.__vf.look(a.yaw, a.pitch), aim);
  await sleep(8000);
  const info = await page.evaluate(() => window.__vf.info());
  console.log(`[fire] camera ${info.x.toFixed(1)},${info.y.toFixed(1)},${info.z.toFixed(1)}`);
  console.log(`[fire] particles ${await page.evaluate(() => (window.__vfParticles ? window.__vfParticles.count() : -1))}`);
  console.log(`[fire] villagers ${await page.evaluate(() => JSON.stringify(window.__vfVillagers ? window.__vfVillagers.list() : null))}`);
  await page.screenshot({ path: join(outDir, 'village-fire.png') });
  console.log('[fire] village-fire.png');
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
