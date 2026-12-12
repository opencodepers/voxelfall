/**
 * Standalone save/reload check.
 *
 * New world, mine one log, save, reload the page, continue the saved world,
 * then confirm the edit and the player position survived. It runs on its own:
 * npm run build && node tools/check/save-reload.mjs
 */

import puppeteer from 'puppeteer';
import { launchBrowser, mineUntilGone, openGame, startServer } from '../playthrough/harness.mjs';
import { aimAtBlock } from '../playthrough/aim.mjs';

const port = 4199;
const server = await startServer(port);
const browser = await launchBrowser(puppeteer);
const page = await openGame(browser, port);
// A check must run at a real desktop size; the 800x600 default let the menu
// footer cover the play button in this VM, which has no system fonts.
await page.setViewport({ width: 1280, height: 720 });

try {
  await page.click('[data-action="play"]');
  await page.waitForFunction(() => window.__vf && window.__vf.ready(), { timeout: 300000 });

  const logs = await page.evaluate(() => {
    const p = window.__vf.info();
    const found = window.__vf.findBlocks(['timber', 'cherrylog'], p.x, p.z, 40);
    const base = found.filter((entry) => {
      const below = window.__vf.blockAt(entry.x, entry.y - 1, entry.z);
      return below !== 'timber' && below !== 'cherrylog';
    });
    const distance = (entry) =>
      Math.hypot(entry.x + 0.5 - p.x, entry.z + 0.5 - p.z) + Math.abs(entry.y + 0.5 - p.y) * 0.5;
    return base.sort((a, b) => distance(a) - distance(b));
  });
  let log = null;
  for (const candidate of logs.slice(0, 6)) {
    if (await aimAtBlock(page, candidate)) {
      log = candidate;
      break;
    }
  }
  if (!log) throw new Error('save/reload: no reachable log near spawn');
  await page.evaluate(() => window.__vf.select(1));
  const gone = await mineUntilGone(page, log);
  const left = await page.evaluate((q) => window.__vf.blockAt(q.x, q.y, q.z), log);
  if (!gone || left !== null) throw new Error(`save/reload: log not mined (${left})`);

  const position = await page.evaluate(() => window.__vf.info());
  const saved = await page.evaluate(async () => {
    const size = await window.__vf.save();
    return { size, raw: localStorage.getItem('voxelfall:world:v2') };
  });
  if (!saved.size || saved.size.bytes <= 0 || !saved.raw) throw new Error('save/reload: no save written');

  await page.reload({ waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => Boolean(window.__vf), { timeout: 60000 });
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-action="continue"]');
    return Boolean(button && !button.hasAttribute('hidden'));
  }, { timeout: 60000 });
  await page.click('[data-action="continue"]');
  await page.waitForFunction(() => window.__vf && window.__vf.ready(), { timeout: 300000 });

  const after = await page.evaluate(() => window.__vf.info());
  await page.evaluate((q) => window.__vf.settle(q.x, q.z, 1), log);
  const restored = await page.evaluate((q) => window.__vf.blockAt(q.x, q.y, q.z), log);
  if (restored !== null) throw new Error('save/reload: mined log came back');
  if (Math.hypot(after.x - position.x, after.z - position.z) > 3) {
    throw new Error('save/reload: player did not resume at the saved spot');
  }
  console.log(
    `save/reload PASS: log ${JSON.stringify(log)} still gone, ${saved.size.bytes} bytes, player at ${after.x.toFixed(1)},${after.z.toFixed(1)}`,
  );
} catch (error) {
  process.exitCode = 1;
  throw error;
} finally {
  // Arm the exit before closing: browser.close() and the preview server can both
  // hold the event loop open, and then the check would hang after its PASS line.
  setTimeout(() => process.exit(process.exitCode ?? 0), 1500);
  await browser.close().catch(() => {});
  server.kill('SIGTERM');
}
