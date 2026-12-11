import { openWorld } from '../capture/rig.mjs';

const POLL_MS = 200;
const VILLAGER_TIMEOUT_MS = 20000;
const SEED = 36657;

export async function stepTrade(page) {
  await page.evaluate(() =>
    window.__vf.setInventory([
      { itemId: 'block:timber', count: 6 },
      { itemId: 'wood_pick', count: 1 },
    ]),
  );
  const villagers = await walkToVillage(page);
  console.log(`[trade] ${villagers.length} villagers at the village`);
  await openTrade(page);
  const panel = await page.evaluate(() => window.__vf.panel());
  if (!panel || !panel.canTrade) throw new Error(`trade: panel not ready (${JSON.stringify(panel)})`);
  const before = await page.evaluate(() => window.__vf.info());
  await page.evaluate(() => window.__vf.press('KeyW', true));
  await new Promise((done) => setTimeout(done, 400));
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
  await continueSaved(page);
  const reloaded = await page.evaluate(() => window.__vf.tradeState());
  if (reloaded.trades[0] !== 1) throw new Error(`trade: count after reload is ${reloaded.trades[0]}`);
  return { logsBefore, logsAfter, blanketsAfter, trades: reloaded.trades };
}

/** Stand at the village centre and poll until the villagers are published. */
async function walkToVillage(page) {
  const { world, sample } = await openWorld(SEED);
  const site = world.spawnVillageSite(SEED, { sample: (x, z) => sample(x, z) });
  if (!site) throw new Error('trade: the generator found no spawn village');
  const plazaY = sample(site.x, site.z).height;
  await page.evaluate((s) => window.__vf.settle(s.x, s.z, 4), site);
  await page.evaluate(
    (s) => window.__vf.teleport(s.x + 0.5, s.y + 1, s.z + 0.5),
    { x: site.x, y: plazaY, z: site.z },
  );
  const deadline = Date.now() + VILLAGER_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const list = await page.evaluate(() => (window.__vfVillagers ? window.__vfVillagers.list() : []));
    if (list.length > 0) return list;
    await new Promise((done) => setTimeout(done, POLL_MS));
  }
  throw new Error(`trade: no villager was published within ${VILLAGER_TIMEOUT_MS / 1000} s at the village`);
}

/** Stand by the first villager and press E, polling for the panel. */
async function openTrade(page) {
  const deadline = Date.now() + VILLAGER_TIMEOUT_MS;
  let opened = false;
  while (!opened && Date.now() < deadline) {
    const villager = await page.evaluate(() => {
      const list = window.__vfVillagers ? window.__vfVillagers.list() : [];
      return list.length > 0 ? list[0] : null;
    });
    if (!villager) throw new Error('trade: the villager list went empty');
    await page.evaluate((v) => window.__vf.settle(Math.floor(v.x), Math.floor(v.z), 2), villager);
    await page.evaluate((v) => window.__vf.teleport(v.x + 1.6, v.y, v.z + 1.6), villager);
    await page.evaluate(
      (v) => window.__vf.aimAt(Math.floor(v.x), Math.floor(v.y) + 1, Math.floor(v.z)),
      villager,
    );
    await new Promise((done) => setTimeout(done, POLL_MS));
    opened = await page.evaluate(() => window.__vf.talk());
  }
  if (!opened) throw new Error('trade: E did not open a villager panel within the timeout');
}

async function continueSaved(page) {
  await page.reload({ waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => Boolean(window.__vf), { timeout: 60000 });
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-action="continue"]');
    return Boolean(button && !button.hasAttribute('hidden'));
  }, { timeout: 60000 });
  await page.click('[data-action="continue"]');
  await page.waitForFunction(() => window.__vf && window.__vf.ready(), { timeout: 300000 });
}
