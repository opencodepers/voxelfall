/**
 * Village frames: the houses from the path in daylight, a room at night with
 * the bed and the warm lights, the doorway, one house from the plaza at night,
 * the campfire at dusk, the trade panel and the message board.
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
const PAD = 2;

if (existsSync(libs)) {
  const arch = ['usr/lib/x86_64-linux-gnu', 'lib/x86_64-linux-gnu'].map((p) => join(libs, p));
  process.env.LD_LIBRARY_PATH = [...arch, process.env.LD_LIBRARY_PATH ?? ''].join(':');
  const fonts = join(libs, 'etc/fonts');
  if (existsSync(fonts)) process.env.FONTCONFIG_PATH = fonts;
  // The sandbox has no /usr/share/fonts, so point fontconfig at the bundled
  // DejaVu files; without this every label and panel line draws blank.
  const conf = join(here, 'fonts.conf');
  if (existsSync(conf)) process.env.FONTCONFIG_FILE = conf;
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
const minX = -(plan.width >> 1);
const minZ = -(plan.depth >> 1);
const ext = { minX, maxX: minX + plan.width - 1, minZ, maxZ: minZ + plan.depth - 1 };
const front = plan.facing > 0 ? ext.maxZ : ext.minZ;
let base = plazaY;
for (let dz = ext.minZ - PAD; dz <= ext.maxZ + PAD; dz += 1) {
  for (let dx = ext.minX - PAD; dx <= ext.maxX + PAD; dx += 1) base = Math.max(base, sample(houseX + dx, houseZ + dz).height);
}
const doorZ = houseZ + front;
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

  // Outside: stand far enough back that all three plots sit inside one frame,
  // and aim at the middle of the village so the chimneys and their smoke read.
  const houses = world.VILLAGE_HOUSES.map((p) => ({ x: site.x + p.dx + 0.5, z: site.z + p.dz + 0.5 }));
  let outsideEye = null;
  let bestScore = -Infinity;
  for (const back of [16, 18, 20]) {
    for (let degrees = 0; degrees < 360; degrees += 10) {
      const angle = (degrees * Math.PI) / 180;
      const x = Math.round(site.x + Math.cos(angle) * back);
      const z = Math.round(site.z + Math.sin(angle) * back);
      const clearance = Math.min(...houses.map((h) => Math.hypot(h.x - x, h.z - z)));
      // About 16 blocks from the nearest house, so one chimney is near.
      if (clearance < 12 || clearance > 22) continue;
      const ground = await page.evaluate((p) => window.__vf.surface(p.x, p.z), { x, z });
      if (ground <= 27) continue;
      // Natural ground only: never stand on a fence, a roof or a plot.
      if (ground !== sample(x, z).height) continue;
      const head = await page.evaluate((p) => window.__vf.blockAt(p.x, p.y + 1, p.z), { x, y: ground, z });
      if (head !== null) continue;
      const above = await page.evaluate((p) => window.__vf.blockAt(p.x, p.y + 2, p.z), { x, y: ground, z });
      if (above !== null) continue;
      const eye = { x: x + 0.5, y: ground + 1, z: z + 0.5 };
      const bearing = Math.atan2(site.x + 0.5 - eye.x, site.z + 0.5 - eye.z);
      let framed = 0;
      for (const h of houses) {
        const own = Math.atan2(h.x - eye.x, h.z - eye.z);
        const delta = Math.abs((((own - bearing + Math.PI * 3) % (Math.PI * 2)) - Math.PI));
        if (delta < 0.6) framed += 1;
      }
      const score = framed * 10 - Math.abs(clearance - 16);
      if (score > bestScore) {
        bestScore = score;
        outsideEye = eye;
      }
    }
  }
  if (!outsideEye) throw new Error('no dry stand point near the village');
  console.log(`[village] outside stand ${outsideEye.x},${outsideEye.z} framed ${bestScore}`);
  await stand(outsideEye, lookAt(outsideEye, { x: site.x + 0.5, y: plazaY + 7, z: site.z + 0.5 }));
  const smoke = await page.evaluate(() => (window.__vfParticles ? window.__vfParticles.count() : -1));
  console.log(`[village] live particles ${smoke}`);
  // Let the chimney plume build before the frame: the pool fills over a few
  // seconds, and the wide shot is the test that smoke reads.
  for (let wait = 0; wait < 40; wait += 1) {
    const alive = await page.evaluate(() => (window.__vfParticles ? window.__vfParticles.count() : 0));
    if (alive >= 42) break;
    await sleep(500);
  }
  console.log(`[village] plume ${await page.evaluate(() => (window.__vfParticles ? window.__vfParticles.count() : -1))}`);
  await grab('village-outside');

  // Inside at night: in the room, facing the bed corner, so the pillow, the
  // blanket, the rug, the sandstone ceiling and the warm lights all show.
  await page.evaluate(() => window.__vf.setTime(20));
  const roomEye = { x: houseX + ext.maxX - 1.4, y: base + 1, z: houseZ + front - plan.facing * 1.2 };
  await stand(roomEye, lookAt(roomEye, { x: houseX + ext.minX + 1.2, y: base + 1.4, z: houseZ - front + plan.facing * 1.5 }));
  await grab('village-inside');

  // Door: in the threshold at dusk, looking down the path to the plaza.
  await page.evaluate(() => window.__vf.setTime(19.5));
  const doorEye = { x: houseX + 0.5, y: base + 1, z: doorZ + plan.facing * 0.05 };
  await stand(doorEye, lookAt(doorEye, { x: houseX + 0.5, y: base + 2, z: doorZ + plan.facing * 20 }));
  await grab('village-door');

  // One house from the plaza at night: lit panes, gate torches and chimney smoke.
  await page.evaluate(() => window.__vf.setTime(21));
  const nightEye = { x: site.x - 3, y: plazaY + 1, z: site.z - 3 };
  await stand(nightEye, lookAt(nightEye, { x: houseX + 0.5, y: base + 4, z: houseZ }));
  await grab('village-night');

  // Campfire at dusk: read the ember block from the world, stand four blocks
  // from it on the plaza side, and look at the fire.
  await page.evaluate(() => window.__vf.setTime(19.6));
  const embers = await page.evaluate(
    (s) => window.__vf.findBlocks(['emberore'], s.x, s.z, 10),
    { x: site.x, z: site.z },
  );
  const fire = embers[0] ?? { x: site.x - 3, y: plazaY + 2, z: site.z + 3 };
  console.log(`[village] fire at ${fire.x},${fire.y},${fire.z} (${embers.length} ember blocks)`);
  const toCentreX = site.x + 0.5 - (fire.x + 0.5);
  const toCentreZ = site.z + 0.5 - (fire.z + 0.5);
  const span = Math.hypot(toCentreX, toCentreZ) || 1;
  const fireEye = {
    x: fire.x + 0.5 + (toCentreX / span) * 4,
    y: plazaY + 1,
    z: fire.z + 0.5 + (toCentreZ / span) * 4,
  };
  await stand(fireEye, lookAt(fireEye, { x: fire.x + 0.5, y: fire.y + 0.4, z: fire.z + 0.5 }));
  await sleep(6000);
  console.log(`[village] fire frame villagers ${JSON.stringify(await page.evaluate(() => (window.__vfVillagers ? window.__vfVillagers.list() : null)))}`);
  await grab('village-fire');

  // Trade: stand by a villager in daylight and open the panel.
  await page.evaluate(() => window.__vf.setTime(10.5));
  const villager = await page.evaluate(() => {
    const list = window.__vfVillagers ? window.__vfVillagers.list() : [];
    return list.length > 0 ? list[0] : null;
  });
  if (villager) {
    await page.evaluate((v) => window.__vf.settle(Math.floor(v.x), Math.floor(v.z), 2), villager);
    const tradeEye = { x: villager.x + 1.6, y: villager.y, z: villager.z + 1.6 };
    await page.evaluate((p) => window.__vf.teleport(p.x, p.y, p.z), tradeEye);
    // Aim a little to the side, so the panel does not cover the villager.
    await page.evaluate(
      (v) => window.__vf.aimAt(Math.floor(v.x) + 2, Math.floor(v.y) + 1, Math.floor(v.z)),
      villager,
    );
    await sleep(1500);
    console.log(`[village] trade panel ${await page.evaluate(() => window.__vf.talk())}`);
    await sleep(700);
    await grab('village-trade');
    await page.evaluate(() => window.__vf.closePanel());
  } else {
    console.log('[village] no villager for the trade frame');
  }

  // Board: three blocks from the post, looking at the three lines.
  const boardEye = { x: site.x + 0.6, y: plazaY + 1, z: site.z + 0.6 };
  await stand(boardEye, lookAt(boardEye, { x: site.x + 3.13, y: plazaY + 3.5, z: site.z + 3.13 }));
  await grab('village-board');

  // Rain: the same stand in rain, so the lit windows and the smoke read against
  // the grey sky. The plume needs a moment to build again.
  await page.evaluate(() => window.__vf.setWeather('rain'));
  await page.evaluate(() => window.__vf.setTime(15));
  await stand(outsideEye, lookAt(outsideEye, { x: site.x + 0.5, y: plazaY + 7, z: site.z + 0.5 }));
  for (let wait = 0; wait < 30; wait += 1) {
    const alive = await page.evaluate(() => (window.__vfParticles ? window.__vfParticles.count() : 0));
    if (alive >= 80) break;
    await sleep(500);
  }
  console.log(`[village] rain particles ${await page.evaluate(() => (window.__vfParticles ? window.__vfParticles.count() : -1))}`);
  await grab('village-rain');
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
