/**
 * Village frames: the houses from the path, a room with the bed and chest, and
 * the doorway. The camera stands by rule: 16 blocks back from the plaza for the
 * outside, on the floor for the room, in the threshold for the door.
 *
 * Usage: npm run build && node tools/capture/village.mjs [seed] [preset]
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openWorld } from './rig.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const outDir = join(root, 'shots');
const port = 4185;
const seed = process.argv[2] ?? '36657';
const preset = process.argv[3] ?? 'high';
const libs = process.env.VF_CHROME_LIBS ?? '/tmp/chrome-libs';
const HALF = 3;

if (existsSync(libs)) {
  const arch = ['usr/lib/x86_64-linux-gnu', 'lib/x86_64-linux-gnu'].map((p) => join(libs, p));
  process.env.LD_LIBRARY_PATH = [...arch, process.env.LD_LIBRARY_PATH ?? ''].join(':');
  const fonts = join(libs, 'etc/fonts');
  if (existsSync(fonts)) process.env.FONTCONFIG_PATH = fonts;
}

const puppeteer = (await import('puppeteer')).default;
mkdirSync(outDir, { recursive: true });

// Read the layout from the same generator the game uses, never by hand.
const { world, sample } = await openWorld(seed);
const query = { sample: (x, z) => sample(x, z) };
const site = world.spawnVillageSite(seed, query);
if (!site) throw new Error('no spawn village for this seed');
const plan = world.VILLAGE_HOUSES[1];
const houseX = site.x + plan.dx;
const houseZ = site.z + plan.dz;
const plazaY = sample(site.x, site.z).height;
let base = plazaY;
for (let dz = -4; dz <= 4; dz += 1) {
  for (let dx = -4; dx <= 4; dx += 1) base = Math.max(base, sample(houseX + dx, houseZ + dz).height);
}
const bedX = houseX - 2;
const bedZ = houseZ - plan.facing * 2;
const doorZ = houseZ + plan.facing * HALF;
console.log(`[village] site ${site.x},${site.z} | house ${houseX},${houseZ} base ${base} facing ${plan.facing}`);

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
    await input.type(String(seed));
  }
  await page.click('[data-action="play"]');
  await page.waitForFunction(() => window.__vf && window.__vf.ready(), { timeout: 300000 });
  await page.evaluate(() => window.__vf.setTime(9.5));
  await sleep(2000);

  const stand = async (feet, aim) => {
    await page.evaluate((p) => window.__vf.teleport(p.x, p.y, p.z), feet);
    await page.evaluate((a) => window.__vf.look(a.yaw, a.pitch), aim);
    await sleep(3000);
  };
  const grab = async (name) => {
    await page.screenshot({ path: join(outDir, `${name}.png`) });
    console.log(`[village] ${name}.png`);
  };

  // Outside: stand on the meadow south of the plaza, looking at the houses.
  const outX = site.x;
  const outZ = site.z + 16;
  const outGround = await page.evaluate((p) => window.__vf.surface(p.x, p.z), { x: outX, z: outZ });
  const outsideEye = { x: outX + 0.5, y: outGround + 1, z: outZ + 0.5 };
  await stand(outsideEye, lookAt(outsideEye, { x: site.x + 0.5, y: plazaY + 2, z: site.z + 0.5 }));
  await grab('village-outside');

  // Inside: on the plank floor, facing the back wall with the bed and chest.
  const roomEye = { x: houseX + 0.5, y: base + 1, z: houseZ + plan.facing * 2 + 0.5 };
  await stand(roomEye, lookAt(roomEye, { x: bedX + 0.5, y: base + 1.3, z: bedZ + 0.5 }));
  await grab('village-inside');

  // Door: in the threshold, looking down the path to the plaza.
  const doorEye = { x: houseX + 0.5, y: base + 1, z: doorZ + plan.facing * 0.05 };
  await stand(doorEye, lookAt(doorEye, { x: houseX + 0.5, y: base + 2, z: doorZ + plan.facing * 20 }));
  await grab('village-door');
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
