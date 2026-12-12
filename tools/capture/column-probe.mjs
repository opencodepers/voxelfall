/**
 * Column probe: measure what fills the pale column above the campfire in the
 * village-dusk frame. It is a tool, not a game change.
 *
 * It stands on the same camera as views.mjs village-dusk, then logs:
 *   - the eye and the aim vector,
 *   - the first block on the centre ray and on three nearby rays,
 *   - the flame plume's published state (anchor, distance, point size),
 *   - any smoke puff (mob kind particle:fog) within 10 blocks of the aim,
 *   - the on-screen pixel size of each, from fov 70 and a 720 px height,
 *   - the pale pixels of the frame itself, as a box in pixels and degrees.
 *
 * Usage: npm run build && node tools/capture/column-probe.mjs
 */

import { createWriteStream, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';
import { launchBrowser, newWorld, openGame, sleep, startServer } from '../playthrough/harness.mjs';
import { openWorld } from './rig.mjs';

const FIRE_EYE = 1.62;
const SEED = 36657;
const VIEW = 'village-dusk';
const FOV = 70;
const HEIGHT = 720;
/** Pixels per radian of view, from the vertical field of view. */
const FOCAL = HEIGHT / 2 / Math.tan((FOV / 2) * (Math.PI / 180));

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const outDir = join(root, 'docs/frames');
const port = 4189;
mkdirSync(outDir, { recursive: true });

const logFile = join(outDir, `${VIEW}.log`);
const logStream = createWriteStream(logFile, { flags: 'w' });
for (const stream of [process.stdout, process.stderr]) {
  const write = stream.write.bind(stream);
  stream.write = (chunk, ...rest) => {
    logStream.write(chunk);
    return write(chunk, ...rest);
  };
}

const say = (text) => console.log(`[${VIEW}] ${text}`);

/** First block along a ray from the eye, by id and position. */
async function firstBlock(page, eye, dir, maxSteps = 600, step = 0.05) {
  return page.evaluate(
    (q) => {
      let x = 0;
      let y = 0;
      let z = 0;
      for (let i = 1; i <= q.steps; i += 1) {
        const t = i * q.step;
        x = Math.floor(q.eye.x + q.dir.x * t);
        y = Math.floor(q.eye.y + q.dir.y * t);
        z = Math.floor(q.eye.z + q.dir.z * t);
        const name = window.__vf.blockAt(x, y, z);
        if (name) return { name, x, y, z, distance: t };
      }
      return null;
    },
    { eye, dir, steps: maxSteps, step },
  );
}

const server = await startServer(port);
const browser = await launchBrowser(puppeteer);
try {
  const page = await openGame(browser, port, 'debug=1&quality=high');
  // Capture-only: no aimed-block wireframe or hover outline in a frame.
  await page.evaluate(() => window.__vf.setSelectionVisible?.(false));
  await page.setViewport({ width: 1280, height: HEIGHT, deviceScaleFactor: 1 });
  await newWorld(page, String(SEED));
  await sleep(1200);

  const { world, sample } = await openWorld(SEED);
  const site = world.spawnVillageSite(SEED, { sample: (x, z) => sample(x, z) });
  if (!site) throw new Error('no spawn village');
  const floor = sample(site.x, site.z).height;
  await page.evaluate((q) => window.__vf.settle(q.x, q.z), { x: site.x, z: site.z });
  const fire = (await page.evaluate((q) => window.__vf.findBlocks(['emberore', 'campfire'], q.x, q.z, 20)[0] ?? null, {
    x: site.x,
    z: site.z,
  })) ?? { x: site.x - 3, y: floor + 2, z: site.z + 3 };
  const fireBase = fire.y - 1;
  const plaza = { x: site.x + 0.5, z: site.z + 0.5 };
  const away = { x: plaza.x - (fire.x + 0.5), z: plaza.z - (fire.z + 0.5) };
  const span = Math.hypot(away.x, away.z) || 1;
  const feet = { x: fire.x + 0.5 + (away.x / span) * 6, y: fireBase, z: fire.z + 0.5 + (away.z / span) * 6 };
  const eyeY = fireBase + FIRE_EYE;
  await page.evaluate((v) => window.__vf.setTime(v), 18);
  await page.evaluate((v) => window.__vf.teleport(v.x, v.y, v.z), { x: feet.x, y: eyeY - 1.62, z: feet.z });
  const aim = { x: fire.x + 0.5, y: fire.y + 1, z: fire.z + 0.5 };
  await page.evaluate((v) => window.__vf.aimAt(v.x, v.y, v.z), aim);
  await page.evaluate((v) => window.__vf.settle(Math.floor(v.x), Math.floor(v.z)), { x: feet.x, z: feet.z });
  // The same correction views.mjs makes: set yaw and pitch straight from the
  // vector to the aim point, so this camera matches the dusk frame.
  const want = await page.evaluate((target) => {
    const info = window.__vf.info();
    const eyeY = info.y + 1.62;
    const dx = target.x - info.x;
    const dy = target.y - eyeY;
    const dz = target.z - info.z;
    return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
  }, aim);
  await page.evaluate((v) => window.__vf.look(v.yaw, v.pitch), want);
  await page.evaluate(() => {
    for (const element of document.querySelectorAll('[data-hud], #hud, .hud')) element.style.display = 'none';
  });
  await sleep(1200);

  const info = await page.evaluate(() => window.__vf.info());
  const look = await page.evaluate(() => window.__vf.target());
  const eye = { x: info.x, y: info.y + 1.62, z: info.z };
  const dir = look?.direction ?? { x: 0, y: 0, z: -1 };
  say(`campfire ${fire.x},${fire.y},${fire.z} | eye ${eye.x.toFixed(2)},${eye.y.toFixed(2)},${eye.z.toFixed(2)}`);
  say(`aim yaw ${look?.yaw?.toFixed(3)} pitch ${look?.pitch?.toFixed(3)} | direction ${dir.x.toFixed(3)},${dir.y.toFixed(3)},${dir.z.toFixed(3)}`);

  // The centre ray and three neighbours, 2 degrees away.
  const basePitch = look?.pitch ?? 0;
  const baseYaw = look?.yaw ?? 0;
  const rays = [
    { label: 'centre', yaw: baseYaw, pitch: basePitch },
    { label: '2 deg left', yaw: baseYaw + (2 * Math.PI) / 180, pitch: basePitch },
    { label: '2 deg right', yaw: baseYaw - (2 * Math.PI) / 180, pitch: basePitch },
    { label: '2 deg up', yaw: baseYaw, pitch: basePitch + (2 * Math.PI) / 180 },
  ];
  const hits = [];
  for (const ray of rays) {
    const d = {
      // The game's own convention: forward is (-sin yaw, sin pitch, -cos yaw).
      x: -Math.sin(ray.yaw) * Math.cos(ray.pitch),
      y: Math.sin(ray.pitch),
      z: -Math.cos(ray.yaw) * Math.cos(ray.pitch),
    };
    const hit = await firstBlock(page, eye, d);
    hits.push({ ray: ray.label, hit });
    say(
      `ray ${ray.label}: ${hit ? `${hit.name} at ${hit.x},${hit.y},${hit.z}, distance ${hit.distance.toFixed(2)} blocks, face ${(FOCAL / hit.distance).toFixed(0)} px for one block` : 'nothing within 30 blocks'}`,
    );
  }

  const flame = await page.evaluate(() => window.__vfFlame ?? null);
  if (flame) {
    const distance = flame.distance;
    say(
      `flame plume: anchor ${flame.position ? `${flame.position.x.toFixed(2)},${flame.position.y.toFixed(2)},${flame.position.z.toFixed(2)}` : 'none'} | ${flame.count} points | visible ${flame.visible} inScene ${flame.inScene} | distance ${distance.toFixed(2)} blocks`,
    );
    say(
      `flame plume size: one point ${flame.pointSize.toFixed(1)} px | plume height 1.05 blocks = ${(FOCAL * 1.05 / Math.max(0.4, distance)).toFixed(0)} px | plume width 0.45 blocks = ${(FOCAL * 0.45 / Math.max(0.4, distance)).toFixed(0)} px`,
    );
    if (Array.isArray(flame.first) && flame.first.length > 0) {
      say(`flame first points (local): ${flame.first.map((p) => p.map((n) => n.toFixed(2)).join(',')).join(' | ')}`);
    }
  } else {
    say('flame plume: no published state (__vfFlame missing)');
  }

  const puffs = await page.evaluate((a) => {
    const list = window.__vfMobs && typeof window.__vfMobs.list === 'function' ? window.__vfMobs.list() : null;
    if (!list) return null;
    return list
      .filter((mob) => String(mob.kind).includes('fog'))
      .map((mob) => ({
        x: mob.x,
        y: mob.y,
        z: mob.z,
        kind: mob.kind,
        distance: Math.hypot(mob.x - a.x, mob.y - a.y, mob.z - a.z),
      }))
      .filter((mob) => mob.distance <= 10)
      .map((mob) => ({ ...mob, size: 1.0 }));
  }, aim);
  if (puffs === null) say('smoke puffs: no __vfMobs list is published, so no puff positions can be read');
  else if (puffs.length === 0) say('smoke puffs: none within 10 blocks of the aim point');
  else say(`smoke puffs within 10 blocks: ${puffs.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)} at ${p.distance.toFixed(1)} blocks`).join(' | ')}`);

  const file = join(outDir, `${VIEW}.png`);
  await page.screenshot({ path: file });

  // A grid of rays through the middle of the frame: the block behind each
  // pixel, so the pale shape can be named cell by cell.
  const grid = [];
  for (const dxPx of [-100, -50, 0, 50, 100]) {
    for (const dyPx of [340, 380, 420, 460, 500]) {
      const yawOff = Math.atan(dxPx / FOCAL);
      // Rows are absolute: turn a row into an offset from the middle.
      const pitchOff = Math.atan((dyPx - HEIGHT / 2) / FOCAL);
      const rayYaw = baseYaw - yawOff;
      const rayPitch = basePitch - pitchOff;
      const d = {
        x: -Math.sin(rayYaw) * Math.cos(rayPitch),
        y: Math.sin(rayPitch),
        z: -Math.cos(rayYaw) * Math.cos(rayPitch),
      };
      const hit = await firstBlock(page, eye, d);
      grid.push({ dxPx, dyPx, hit });
    }
  }
  for (const row of [340, 380, 420, 460, 500]) {
    const cells = grid
      .filter((cell) => cell.dyPx === row)
      .map((cell) => `${cell.dxPx}:${cell.hit ? `${cell.hit.name}@${cell.hit.x},${cell.hit.y},${cell.hit.z}` : 'air'}`);
    say(`pixel row ${row}: ${cells.join(' | ')}`);
  }

  // The pale pixels of the frame: what the eye calls the cream column.
  const dataUrl = `data:image/png;base64,${readFileSync(file).toString('base64')}`;
  const pale = await page.evaluate(async (url) => {
    const image = new Image();
    await new Promise((done, fail) => {
      image.onload = done;
      image.onerror = fail;
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let minX = 1e9;
    let minY = 1e9;
    let maxX = -1;
    let maxY = -1;
    let count = 0;
    for (let y = 0; y < canvas.height; y += 1) {
      for (let x = 0; x < canvas.width; x += 1) {
        const index = (y * canvas.width + x) * 4;
        const r = data[index];
        const g = data[index + 1];
        const b = data[index + 2];
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        // Pale: bright and nearly grey, the cream the eye sees.
        if (max < 205 || max - min > 26) continue;
        count += 1;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
    // Mean colour of two bands: over the flame anchor and beside it.
    const band = (x0, x1, y0, y1) => {
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let y = y0; y <= y1; y += 1) {
        for (let x = x0; x <= x1; x += 1) {
          const i = (y * canvas.width + x) * 4;
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
          n += 1;
        }
      }
      return n === 0 ? null : { r: r / n, g: g / n, b: b / n, n };
    };
    const over = band(600, 680, 300, 350);
    const beside = band(760, 840, 300, 350);
    return count === 0
      ? null
      : { minX, minY, maxX, maxY, count, width: canvas.width, height: canvas.height, over, beside };
  }, dataUrl);
  if (pale) {
    say(
      `frame pale pixels: box ${pale.minX},${pale.minY} to ${pale.maxX},${pale.maxY} (${pale.maxX - pale.minX + 1} x ${pale.maxY - pale.minY + 1} px, ${pale.count} pixels)`,
    );
    say(
      `frame pale box height ${pale.maxY - pale.minY + 1} px = ${(((pale.maxY - pale.minY + 1) / FOCAL) * (180 / Math.PI)).toFixed(1)} deg | centre x ${((pale.minX + pale.maxX) / 2 - pale.width / 2).toFixed(0)} px from the middle`,
    );
    if (pale.over && pale.beside) {
      say(
        `colour over the flame anchor rows 300-350: ${pale.over.r.toFixed(0)},${pale.over.g.toFixed(0)},${pale.over.b.toFixed(0)} | beside it: ${pale.beside.r.toFixed(0)},${pale.beside.g.toFixed(0)},${pale.beside.b.toFixed(0)}`,
      );
    }
  } else {
    say('frame pale pixels: none found at this threshold');
  }
  say(`frame written to ${file}`);
} catch (error) {
  const stack = String(error?.stack ?? '').split('\n').slice(0, 20).join('\n');
  console.error(`[${VIEW}] failed: ${error?.message ?? error}\n${stack}`);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill('SIGTERM');
  logStream.end();
}
