/**
 * Trade step: walk to the village, wait for a published villager with a hard
 * timeout, press E on the nearest one, take one trade, prove the panel holds
 * the player still, then save, reload and confirm the count survived.
 */

import { openWorld } from '../capture/rig.mjs';

const POLL_MS = 150;
const WAIT_MS = 10000;
const SEED = 36657;

export async function stepTrade(page) {
  await page.evaluate(() =>
    window.__vf.setInventory([
      { itemId: 'block:timber', count: 6 },
      { itemId: 'wood_pick', count: 1 },
    ]),
  );

  // The site comes from the seed the world is really running, never a guess.
  const running = await page.evaluate(() => window.__vf.seed());
  if (running !== SEED) throw new Error(`trade: the world runs seed ${running}, want ${SEED}`);
  const site = await villageSite();
  console.log(`[trade] seed ${running} | site ${site.x},${site.z}`);
  await page.evaluate((s) => window.__vf.settle(s.x, s.z, 4), site);
  await page.evaluate((s) => window.__vf.teleport(s.x + 0.5, s.y + 1, s.z + 0.5), site);

  const list = await waitForVillagers(page);
  if (list.length === 0) {
    const info = await page.evaluate(() => window.__vf.info());
    const embers = await page.evaluate(
      (i) => window.__vf.findBlocks(['emberore'], Math.floor(i.x), Math.floor(i.z), 12),
      info,
    );
    const fire = embers[0] ?? null;
    const distance = fire ? Math.hypot(fire.x - info.x, fire.z - info.z).toFixed(1) : 'none';
    throw new Error(
      `trade: no villager after ${WAIT_MS / 1000} s (count 0, player ${info.x.toFixed(1)},${info.y.toFixed(1)},${info.z.toFixed(1)}, campfire ${distance} blocks away)`,
    );
  }
  console.log(`[trade] ${list.length} villagers at the village`);

  const villager = list[0];
  await page.evaluate((v) => window.__vf.settle(Math.floor(v.x), Math.floor(v.z), 2), villager);
  await page.evaluate((v) => window.__vf.teleport(v.x + 1.5, v.y, v.z + 1.5), villager);
  await page.evaluate(
    (v) => window.__vf.aimAt(Math.floor(v.x), Math.floor(v.y) + 1, Math.floor(v.z)),
    villager,
  );

  let opened = false;
  const deadline = Date.now() + WAIT_MS;
  while (!opened && Date.now() < deadline) {
    opened = await page.evaluate(() => window.__vf.talk());
    if (!opened) {
      await page.evaluate(
        (v) => window.__vf.aimAt(Math.floor(v.x), Math.floor(v.y) + 1, Math.floor(v.z)),
        villager,
      );
      await new Promise((done) => setTimeout(done, POLL_MS));
    }
  }
  if (!opened) {
    const state = await page.evaluate(() => window.__vf.tradeState());
    throw new Error(`trade: E opened no panel within ${WAIT_MS / 1000} s (${JSON.stringify(state)})`);
  }

  const panel = await page.evaluate(() => window.__vf.panel());
  if (!panel || !panel.canTrade) throw new Error(`trade: panel not ready (${JSON.stringify(panel)})`);

  // The panel must hold the player still: hold W and check the position.
  const before = await page.evaluate(() => window.__vf.info());
  await page.evaluate(() => window.__vf.press('KeyW', true));
  await new Promise((done) => setTimeout(done, 250));
  await page.evaluate(() => window.__vf.press('KeyW', false));
  const after = await page.evaluate(() => window.__vf.info());
  const moved = Math.hypot(after.x - before.x, after.z - before.z);
  if (moved > 0.05) throw new Error(`trade: the player moved ${moved.toFixed(2)} with the panel open`);

  const logsBefore = await page.evaluate(() => window.__vf.inventoryCount('block:timber'));
  const blanketsBefore = await page.evaluate(() => window.__vf.inventoryCount('block:blanket_rose'));
  if (!(await page.evaluate(() => window.__vf.tradeYes()))) throw new Error('trade: the yes button did not fire');
  const logsAfter = await page.evaluate(() => window.__vf.inventoryCount('block:timber'));
  const blanketsAfter = await page.evaluate(() => window.__vf.inventoryCount('block:blanket_rose'));
  if (logsBefore - logsAfter !== 4) throw new Error(`trade: took ${logsBefore - logsAfter} logs, want 4`);
  if (blanketsAfter - blanketsBefore !== 1) throw new Error('trade: no blanket given');
  await page.screenshot({ path: 'shots/playthrough/trade.png' });
  await page.evaluate(() => window.__vf.closePanel());

  const state = await page.evaluate(() => window.__vf.tradeState());
  if (state.trades[0] !== 1) throw new Error(`trade: count is ${state.trades[0]}, want 1`);

  await page.evaluate(async () => {
    await window.__vf.save();
  });
  console.log(`[trade] frame ${(await page.evaluate(() => window.__vf.perf())).frameMs.toFixed(0)} ms`);
  const reloadStart = Date.now();
  await continueSaved(page, { x: before.x, z: before.z });
  console.log(`[trade] reload took ${((Date.now() - reloadStart) / 1000).toFixed(1)} s`);
  const reloaded = await page.evaluate(() => window.__vf.tradeState());
  if (reloaded.trades[0] !== 1) throw new Error(`trade: count after reload is ${reloaded.trades[0]}`);
  return { logsBefore, logsAfter, blanketsAfter, trades: reloaded.trades };
}

/** The village centre, read from the same generator the game uses. */
async function villageSite() {
  const { world, sample } = await openWorld(SEED);
  const site = world.spawnVillageSite(SEED, { sample: (x, z) => sample(x, z) });
  if (!site) throw new Error('trade: the generator found no spawn village');
  return { x: site.x, y: sample(site.x, site.z).height, z: site.z };
}

/** Poll the published villagers with a hard timeout. */
async function waitForVillagers(page) {
  const deadline = Date.now() + WAIT_MS;
  while (Date.now() < deadline) {
    const list = await page.evaluate(() => (window.__vfVillagers ? window.__vfVillagers.list() : []));
    if (list.length > 0) return list;
    await new Promise((done) => setTimeout(done, POLL_MS));
  }
  return [];
}

/** What the page is after the reload, so a stuck continue names itself. */
async function pageState(page) {
  return page.evaluate(() => {
    let save = null;
    try {
      for (const key of Object.keys(localStorage)) {
        if (!key.includes('save')) continue;
        const raw = JSON.parse(localStorage.getItem(key));
        save = { key, version: raw.version ?? null, frame: raw.frame ?? null, pos: raw.player ?? null };
      }
    } catch (error) {
      save = String(error);
    }
    return {
      title: document.title,
      canvas: Boolean(document.querySelector('canvas')),
      menu: Boolean(document.querySelector('[data-action="play"]')),
      cont: Boolean(document.querySelector('[data-action="continue"]')),
      keys: Object.keys(localStorage),
      save,
      vf: Boolean(window.__vf),
      ready: window.__vf ? window.__vf.ready() : null,
      mode: window.__vf ? window.__vf.mode() : null,
      world: Boolean(window.__vfWorld),
    };
  });
}

async function continueSaved(page, at) {
  const started = Date.now();
  await page.reload({ waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => Boolean(window.__vf), { timeout: 60000 });
  console.log(`[reload] app back after ${Date.now() - started} ms`);
  await new Promise((done) => setTimeout(done, 2000));
  console.log(`[reload 2s] ${JSON.stringify(await pageState(page))}`);
  await new Promise((done) => setTimeout(done, 8000));
  console.log(`[reload 10s] ${JSON.stringify(await pageState(page))}`);

  // Click the control by its own label, so a renamed action is not a silent miss.
  const clicked = await page.evaluate(() => {
    const button = Array.from(document.querySelectorAll('button')).find((element) =>
      /continue/i.test(element.textContent ?? ''),
    );
    if (!button) return 'no continue button';
    button.click();
    return 'clicked';
  });
  console.log(`[reload] continue ${clicked}`);
  const canvasAt = Date.now();
  const canvas = await page
    .waitForSelector('canvas', { timeout: 60000 })
    .then(() => `${Date.now() - canvasAt} ms`)
    .catch(() => 'no canvas');
  // Two separate signals, each with its own clear line when it never comes.
  const built = await page
    .evaluate((p) => window.__vfWorld.waitBuilt(p.x, p.z, 120000), at)
    .then((r) => `built ${r.ms} ms`)
    .catch((error) => `no built record: ${error.message}`);
  const readyAt = Date.now();
  const ready = await page
    .waitForFunction(() => window.__vf && window.__vf.ready(), { timeout: 120000 })
    .then(() => `ready ${Date.now() - readyAt} ms`)
    .catch(() => 'no ready signal');
  console.log(`[trade] reload signals | canvas ${canvas} | ${built} | ${ready}`);
  if (!built.startsWith('built')) throw new Error(`trade: reload ${built}`);
  if (!ready.startsWith('ready')) throw new Error(`trade: reload ${ready} after 120 s`);
}
