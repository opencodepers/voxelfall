/**
 * Three reference views for look comparisons.
 *
 * - village-noon: the close campfire camera from village-extras.mjs, at noon.
 * - forest-golden: stand in a timber cluster at 16.5 and aim at a trunk.
 * - cave-torch: a roofed pocket with a torch on the wall. This is a built
 *   overhang under a village eave, NOT a natural cave; seed 36657 has no cave
 *   cell with air for two blocks ahead.
 *
 * Every run writes its whole stdout and stderr to docs/frames/<view>.log. A
 * failure prints the message and the first twenty stack lines, then exits 1.
 *
 * The numbers compare before and after only: this browser draws in software
 * (SwiftShader), so its frame gap says how fast the rasteriser is, not how fast
 * the game runs on a GPU. The tool prints the JS time the app spends per frame,
 * the gap between frames, the draw calls and the triangles.
 *
 * Usage: npm run build && node tools/capture/views.mjs --view village-noon
 */

import { createWriteStream, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';
import { launchBrowser, newWorld, openGame, sleep, startServer } from '../playthrough/harness.mjs';
import { pickSightLine } from './village-extras.mjs';
import { openWorld } from './rig.mjs';

/** The fire-frame eye height, the same one the village capture uses. */
const FIRE_EYE = 1.62;

/** Yaw and pitch that look from one point at another, as village.mjs does it. */
function lookAt(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
}

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const outDir = join(root, 'docs/frames');
const port = 4187;

function arg(name, fallback = null) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const viewName = arg('view', 'village-noon');
const seed = Number(arg('seed', '36657'));
const hudOff = arg('hud', 'on') === 'off';
const query = `quality=${arg('preset', 'high')}${arg('query') ? `&${arg('query')}` : ''}`;

mkdirSync(outDir, { recursive: true });

// Every line the run prints goes to the console and to the view's own log.
const logFile = join(outDir, `${viewName}.log`);
const logStream = createWriteStream(logFile, { flags: 'w' });
for (const stream of [process.stdout, process.stderr]) {
  const write = stream.write.bind(stream);
  stream.write = (chunk, ...rest) => {
    logStream.write(chunk);
    return write(chunk, ...rest);
  };
}

/** Plant names that do not block a view: the camera may look over them. */
const PLANTS = ['grass', 'flower', 'meadow', 'snowgrass', 'fern', 'sapling', 'blossom', 'wheat', 'bush'];

let page = null;

/** True when the world reports no block in this cell. */
async function isAir(x, y, z) {
  return page.evaluate((q) => window.__vf.blockAt(q.x, q.y, q.z) === null, {
    x: Math.floor(x),
    y: Math.floor(y),
    z: Math.floor(z),
  });
}

/** The block name in a cell, or null for air. */
async function blockName(x, y, z) {
  return page.evaluate((q) => window.__vf.blockAt(q.x, q.y, q.z), {
    x: Math.floor(x),
    y: Math.floor(y),
    z: Math.floor(z),
  });
}

/** Air, or a plant the camera can look over. */
async function clear(x, y, z) {
  const name = await blockName(x, y, z);
  if (name === null) return true;
  return PLANTS.some((plant) => name.includes(plant));
}

/** The village view: the close fire camera, at noon. */
async function villageView() {
  const { world, sample } = await openWorld(seed);
  const site = world.spawnVillageSite(seed, { sample: (x, z) => sample(x, z) });
  if (!site) throw new Error(`no spawn village for seed ${seed}`);
  const floor = sample(site.x, site.z).height;
  await page.evaluate((q) => window.__vf.settle(q.x, q.z), { x: site.x, z: site.z });
  const found = await page.evaluate((q) => window.__vf.findBlocks(['emberore', 'campfire'], q.x, q.z, 20)[0] ?? null, {
    x: site.x,
    z: site.z,
  });
  const fire = found ?? { x: site.x - 3, y: floor + 2, z: site.z + 3 };
  const fireBase = fire.y - 1;
  // Stand 6 blocks from the fire, on the ray from the fire to the plaza centre.
  const plaza = { x: site.x + 0.5, z: site.z + 0.5 };
  const away = { x: plaza.x - (fire.x + 0.5), z: plaza.z - (fire.z + 0.5) };
  const span = Math.hypot(away.x, away.z) || 1;
  const feet = {
    x: fire.x + 0.5 + (away.x / span) * 6,
    y: fireBase,
    z: fire.z + 0.5 + (away.z / span) * 6,
  };
  const eye = { x: feet.x, y: fireBase + FIRE_EYE, z: feet.z };
  // The first block the eye-to-fire ray meets must be the fire's own cell.
  const hit = await page.evaluate(
    (q) => {
      const steps = 60;
      for (let i = 1; i < steps; i += 1) {
        const t = i / steps;
        const x = Math.floor(q.eye.x + (q.fire.x - q.eye.x) * t);
        const y = Math.floor(q.eye.y + (q.fire.y - q.eye.y) * t);
        const z = Math.floor(q.eye.z + (q.fire.z - q.eye.z) * t);
        if (x === q.fire.x && y === q.fire.y && z === q.fire.z) continue;
        const name = window.__vf.blockAt(x, y, z);
        if (name) return { name, x, y, z };
      }
      return null;
    },
    { eye, fire: { x: fire.x, y: fire.y, z: fire.z } },
  );
  console.log(`[${viewName}] first block on the eye-to-fire ray: ${hit ? `${hit.name} at ${hit.x},${hit.y},${hit.z}` : 'nothing, the ray is clear'}`);
  // Aim at the flame, one block above the ember, not at the ember's own cell.
  const aimPoint = { x: fire.x + 0.5, y: fire.y + 1, z: fire.z + 0.5 };
  return {
    time: viewName === 'village-dusk' ? 18 : 12,
    x: feet.x,
    y: eye.y,
    z: feet.z,
    aim: aimPoint,
    note: `campfire ${fire.x},${fire.y},${fire.z} | close fire camera`,
  };
}

/** The forest view: stand in a timber cluster at 16.5 and aim at a trunk. */
async function forestView() {
  const { world, sample } = await openWorld(seed);
  const site = world.spawnVillageSite(seed, { sample: (x, z) => sample(x, z) }) ?? { x: 0, z: 0 };
  let best = null;
  for (let angle = 0; angle < 16; angle += 1) {
    const x = Math.round(site.x + Math.cos(angle * 0.39) * 70);
    const z = Math.round(site.z + Math.sin(angle * 0.39) * 70);
    const logs = await page.evaluate((q) => window.__vf.findBlocks(['timber', 'cherrylog'], q.x, q.z, 18), { x, z });
    if (logs.length > (best?.logs.length ?? 0)) best = { logs, x, z };
  }
  if (!best) throw new Error('no timber cluster within reach of the village');
  const trunk = best.logs[Math.floor(best.logs.length / 2)];
  const aim = { x: trunk.x + 0.5, y: trunk.y + 1.6, z: trunk.z + 0.5 };
  const tried = [];
  for (let angle = 0; angle < 12; angle += 1) {
    const a = (angle / 12) * Math.PI * 2;
    for (let step = 3; step <= 6; step += 1) {
      const gx = Math.round(trunk.x + Math.cos(a) * step);
      const gz = Math.round(trunk.z + Math.sin(a) * step);
      for (const lift of [1, 2, 3]) {
        const feet = { x: gx + 0.5, y: sample(gx, gz).height + lift, z: gz + 0.5 };
        const ahead = { x: feet.x + Math.sign(aim.x - feet.x), y: feet.y + 1, z: feet.z + Math.sign(aim.z - feet.z) };
        const eyeOk = await isAir(feet.x, feet.y + 1, feet.z);
        const aheadOk = eyeOk && (await clear(ahead.x, ahead.y, ahead.z));
        if (!eyeOk || !aheadOk) {
          tried.push(`${gx},${feet.y},${gz}: ${eyeOk ? 'ahead blocked' : 'eye blocked'}`);
          continue;
        }
        console.log(`[forest-golden] tried ${tried.length + 1} cells, ${tried.length} rejected: ${tried.slice(0, 3).join(' | ')}`);
        return { time: 16.5, x: feet.x, y: feet.y + 1.62, z: feet.z, aim, note: `timber ${trunk.x},${trunk.y},${trunk.z} | ${best.logs.length} logs near ${best.x},${best.z}` };
      }
    }
  }
  console.log(`[forest-golden] tried ${tried.length} cells, all rejected: ${tried.slice(0, 6).join(' | ')}`);
  throw new Error(`no clear cell around the timber cluster after ${tried.length} attempts`);
}

/** The cave view: a real cave cell from __vf.findCave, torch on the wall. */
async function caveView() {
  const found = await page.evaluate(() => window.__vf.findCave());
  if (!found) {
    console.log('[cave-torch] no standable cave cell in the loaded chunks: no frame');
    return null;
  }
  const ahead = found.ahead;
  return {
    time: 21.5,
    x: found.x + 0.5,
    y: found.y + 1.62,
    z: found.z + 0.5,
    aim: { x: found.x + 0.5 + ahead.dx * 3, y: found.y + 1, z: found.z + 0.5 + ahead.dz * 3 },
    torch: { target: { x: found.torch.x, y: found.torch.y, z: found.torch.z } },
    note: `cave cell ${found.x},${found.y},${found.z} ahead ${ahead.dx},${ahead.dz}`,
  };
}

/**
 * The old built-overhang cave view, kept for a world without cave cells.
 */
async function overhangView() {
  const { world, sample } = await openWorld(seed);
  const site = world.spawnVillageSite(seed, { sample: (x, z) => sample(x, z) });
  if (!site) throw new Error('no village for the overhang');
  for (let ring = 1; ring <= 8; ring += 1) {
    for (let angle = 0; angle < 12; angle += 1) {
      const a = (angle / 12) * Math.PI * 2;
      const x = Math.round(site.x + Math.cos(a) * ring * 2);
      const z = Math.round(site.z + Math.sin(a) * ring * 2);
      await page.evaluate((q) => window.__vf.settle(q.x, q.z), { x, z });
      const top = sample(x, z).height;
      const found = await page.evaluate((q) => {
        const name = (a, b, c) => window.__vf.blockAt(a, b, c);
        for (let depth = 1; depth <= 6; depth += 1) {
          const y = q.top + 1 - depth;
          if (name(q.x, y, q.z) !== null) continue;
          if (name(q.x, y + 1, q.z) !== null) continue;
          if (name(q.x, y + 2, q.z) === null) continue;
          if (name(q.x, y - 1, q.z) === null) continue;
          if (name(q.x + 1, y + 1, q.z) === null) continue;
          return { y, roof: name(q.x, y + 2, q.z) };
        }
        return null;
      }, { x, top });
      if (!found) continue;
      return {
        time: 21.5,
        x: x + 0.5,
        y: found.y + 1.62,
        z: z + 0.5,
        aim: { x: x + 1, y: found.y + 0.6, z: z + 0.5 },
        torch: { target: { x: x + 1, y: found.y, z } },
        note: `built overhang under ${found.roof} at ${x},${found.y},${z} (not a natural cave)`,
      };
    }
  }
  throw new Error('no roofed pocket near the plaza for the overhang');
}

/** JS time per frame, frame gap and the renderer counters. Comparison only. */
async function measure() {
  return page.evaluate(
    () =>
      new Promise((done) => {
        // The app measures its own frame work with performance.now(); this
        // reads that counter instead of wrapping a private renderer.
        const gaps = [];
        let last = 0;
        let seen = 0;
        const step = (now) => {
          if (last > 0) gaps.push(now - last);
          last = now;
          seen += 1;
          if (seen < 121) requestAnimationFrame(step);
          else {
            const perf = window.__vf.perf();
            const sorted = [...gaps].sort((a, b) => a - b);
            done({
              jsMs: perf.frameMs,
              gapMs: gaps.reduce((sum, gap) => sum + gap, 0) / Math.max(1, gaps.length),
              p95: sorted[Math.floor(sorted.length * 0.95)] ?? 0,
              drawCalls: perf.drawCalls,
              triangles: perf.triangles,
            });
          }
        };
        requestAnimationFrame(step);
      }),
  );
}

const server = await startServer(port);
const browser = await launchBrowser(puppeteer);
try {
  page = await openGame(browser, port, query);
  // Capture-only: no aimed-block wireframe or hover outline in a frame.
  await page.evaluate(() => window.__vf.setSelectionVisible?.(false));
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  await newWorld(page, String(seed));
  await sleep(1200);

  const view =
    viewName === 'forest-golden'
      ? await forestView()
      : viewName === 'cave-torch'
        ? await caveView()
        : await villageView();
  if (!view) {
    console.log(`[${viewName}] no view for this seed`);
    process.exitCode = 1;
    throw new Error('no view');
  }
  const camera = {
    time: Number(arg('time', String(view.time))),
    x: Number(arg('x', String(view.x))),
    y: Number(arg('y', String(view.y))),
    z: Number(arg('z', String(view.z))),
  };
  await page.evaluate((v) => window.__vf.setTime(v), camera.time);
  await page.evaluate((v) => window.__vf.teleport(v.x, v.y - 1.62, v.z), camera);
  await page.evaluate((v) => window.__vf.aimAt(v.x, v.y, v.z), view.aim);
  // Read the camera back. If the aim is still off the subject, set yaw and
  // pitch straight from the vector to it: one line of maths, no new logic.
  const aimError = await page.evaluate((target) => {
    const report = window.__vf.target();
    const info = window.__vf.info();
    const eyeY = info.y + 1.62;
    const dx = target.x - info.x;
    const dy = target.y - eyeY;
    const dz = target.z - info.z;
    const want = { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
    const have = report ? { yaw: report.yaw, pitch: report.pitch } : null;
    if (!have) return { want, off: 180 };
    const off = (Math.abs(have.yaw - want.yaw) + Math.abs(have.pitch - want.pitch)) * (180 / Math.PI);
    return { want, off };
  }, view.aim);
  if (aimError.off > 2) {
    console.log(`[${viewName}] aim off ${aimError.off.toFixed(1)} deg after aimAt: setting yaw and pitch directly`);
    await page.evaluate((v) => window.__vf.look(v.yaw, v.pitch), aimError.want);
  }
  if (arg('yaw') !== null || arg('pitch') !== null) {
    await page.evaluate((v) => window.__vf.look(v.yaw, v.pitch), { yaw: Number(arg('yaw', '0')), pitch: Number(arg('pitch', '0')) });
  }
  if (view.torch) {
    await page.evaluate((v) => window.__vf.aimAt(v.x, v.y, v.z), view.torch.target);
    await page.evaluate(() => {
      window.__vf.setInventory([{ itemId: 'block:torch', count: 4 }, null, null, null]);
      window.__vf.select(0);
      window.__vf.place();
    });
    await sleep(600);
    // Verify the torch landed, then keep the aim on it for the shot.
    const torchBlock = await page.evaluate((t) => window.__vf.blockAt(t.x, t.y, t.z), view.torch.target);
    console.log(`[${viewName}] torch block reads ${torchBlock} at ${view.torch.target.x},${view.torch.target.y},${view.torch.target.z}`);
    view.aim = { x: view.torch.target.x + 0.5, y: view.torch.target.y + 0.5, z: view.torch.target.z + 0.5 };
    await page.evaluate((v) => window.__vf.aimAt(v.x, v.y, v.z), view.aim);
  }
  await page.evaluate((v) => window.__vf.settle(Math.floor(v.x), Math.floor(v.z)), camera);
  if (hudOff) {
    await page.evaluate(() => {
      for (const element of document.querySelectorAll('[data-hud], #hud, .hud')) element.style.display = 'none';
    });
  }
  await sleep(1200);

  const eye = await page.evaluate(() => window.__vf.info());
  const angle = await page.evaluate((target) => {
    const report = window.__vf.target();
    if (!report) return 999;
    const info = window.__vf.info();
    const d = report.direction;
    const eyeY = info.y + 1.62;
    const dx = target.x - info.x;
    const dy = target.y - eyeY;
    const dz = target.z - info.z;
    const dot = (d.x * dx + d.y * dy + d.z * dz) / (Math.hypot(d.x, d.y, d.z) * Math.hypot(dx, dy, dz));
    return (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI;
  }, view.aim);
  const stats = await measure();
  const file = join(outDir, `${viewName}.png`);
  await page.screenshot({ path: file });
  const look = await page.evaluate(() => window.__vf.target());
  console.log(
    `[${viewName}] ${view.note} | camera ${eye.x.toFixed(1)},${eye.y.toFixed(1)},${eye.z.toFixed(1)} | time ${camera.time}`,
  );
  console.log(
    `[${viewName}] view yaw ${(look?.yaw ?? 0).toFixed(3)} pitch ${(look?.pitch ?? 0).toFixed(3)} ` +
      `| fire ${view.aim.x.toFixed(1)},${view.aim.y.toFixed(1)},${view.aim.z.toFixed(1)}`,
  );
  console.log(
    `[${viewName}] js ${stats.jsMs.toFixed(1)} ms/frame | gap ${stats.gapMs.toFixed(0)} ms (p95 ${stats.p95.toFixed(0)}) ` +
      `| draw calls ${stats.drawCalls} | triangles ${stats.triangles} | aim off centre ${angle.toFixed(1)} deg | ${file}`,
  );
  console.log(`[${viewName}] software renderer: js time and gap compare before and after only, never speed on a GPU`);
} catch (error) {
  const stack = String(error?.stack ?? '').split('\n').slice(0, 20).join('\n');
  console.error(`[${viewName}] failed: ${error?.message ?? error}\n${stack}`);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill('SIGTERM');
  logStream.end();
}
