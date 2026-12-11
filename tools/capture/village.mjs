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
const seedArg = process.argv[2] ?? '36657';
/** The generator takes a number; the seed field takes the text. */
const seed = Number(seedArg);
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
const { world, sample, spawn: spawnPoint } = await openWorld(seed);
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
    await input.type(seedArg);
  }
  await page.click('[data-action="play"]');
  await page.waitForFunction(() => window.__vf && window.__vf.ready(), { timeout: 300000 });
  await page.evaluate(() => window.__vf.setTime(9.5));
  await sleep(2000);

  const stand = async (feet, aim) => {
    await page.evaluate((p) => window.__vf.settle(Math.floor(p.x), Math.floor(p.z), 2), feet);
    await page.evaluate((p) => window.__vf.teleport(p.x, p.y, p.z), feet);
    await page.evaluate((a) => window.__vf.look(a.yaw, a.pitch), aim);
    await sleep(5000);
    const info = await page.evaluate(() => window.__vf.info());
    console.log(
      `[village] camera ${info.x.toFixed(1)},${info.y.toFixed(1)},${info.z.toFixed(1)}` +
        ` feet ${JSON.stringify(await page.evaluate((p) => window.__vf.blockAt(Math.floor(p.x), Math.floor(p.y) - 1, Math.floor(p.z)), feet))}`,
    );
  };
  const grab = async (name) => {
    await page.screenshot({ path: join(outDir, `${name}.png`) });
    console.log(`[village] ${name}.png`);
  };

  // Outside: stand on dry ground with a clear line to the plaza and room
  // around the camera, so the frame shows the houses, not one wall.
  const houses = world.VILLAGE_HOUSES.map((p) => ({ x: site.x + p.dx, z: site.z + p.dz }));
  const segmentDistance = (ax, az, bx, bz, px, pz) => {
    const dx = bx - ax;
    const dz = bz - az;
    const length = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / length));
    return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
  };
  let outsideEye = null;
  let bestScore = -Infinity;
  for (const back of [18, 20, 16]) {
    for (let degrees = 0; degrees < 360; degrees += 15) {
      const angle = (degrees * Math.PI) / 180;
      const x = Math.round(site.x + Math.cos(angle) * back);
      const z = Math.round(site.z + Math.sin(angle) * back);
      const clearance = Math.min(...houses.map((h) => Math.hypot(h.x - x, h.z - z)));
      if (clearance < 9) continue;
      const sight = Math.min(...houses.map((h) => segmentDistance(x, z, site.x, site.z, h.x, h.z)));
      if (sight < 4) continue;
      const ground = await page.evaluate((p) => window.__vf.surface(p.x, p.z), { x, z });
      if (ground <= 27) continue;
      const head = await page.evaluate((p) => window.__vf.blockAt(p.x, p.y + 1, p.z), { x, y: ground, z });
      if (head !== null) continue;
      const score = sight + clearance * 0.2 - Math.abs(back - 18);
      if (score > bestScore) {
        bestScore = score;
        outsideEye = { x: x + 0.5, y: ground + 1, z: z + 0.5 };
      }
    }
  }
  if (!outsideEye) throw new Error('no dry stand point near the village');
  await stand(outsideEye, lookAt(outsideEye, { x: site.x + 0.5, y: plazaY + 2, z: site.z + 0.5 }));
  await grab('village-outside');

  // Inside: on the plank floor, facing the back wall with the bed and chest.
  const roomEye = { x: houseX + 0.5, y: base + 1, z: houseZ + plan.facing * 2.4 };
  await stand(roomEye, lookAt(roomEye, { x: houseX + 0.5, y: base + 1.2, z: houseZ - plan.facing * 3 }));
  await grab('village-inside');

  // Door: in the threshold, looking down the path to the plaza.
  const doorEye = { x: houseX + 0.5, y: base + 1, z: doorZ + plan.facing * 0.05 };
  await stand(doorEye, lookAt(doorEye, { x: houseX + 0.5, y: base + 2, z: doorZ + plan.facing * 20 }));
  await grab('village-door');
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
