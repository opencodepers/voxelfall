/**
 * Trade step: stand by a villager, press E, take one trade, prove the panel
 * holds the player still, then save, reload and confirm the count survived.
 */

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

export async function stepTrade(page) {
  await page.evaluate(() =>
    window.__vf.setInventory([
      { itemId: 'block:timber', count: 6 },
      { itemId: 'wood_pick', count: 1 },
    ]),
  );

  // Walk up to a villager: the debug URL publishes their live positions.
  let opened = false;
  for (let attempt = 0; attempt < 12 && !opened; attempt += 1) {
    const villager = await page.evaluate(() => {
      const list = window.__vfVillagers ? window.__vfVillagers.list() : [];
      return list.length > 0 ? list[0] : null;
    });
    if (!villager) throw new Error('trade: no villager published');
    await page.evaluate((v) => window.__vf.settle(Math.floor(v.x), Math.floor(v.z), 2), villager);
    await page.evaluate((v) => window.__vf.teleport(v.x + 1.6, v.y, v.z + 1.6), villager);
    await page.evaluate(
      (v) => window.__vf.aimAt(Math.floor(v.x), Math.floor(v.y) + 1, Math.floor(v.z)),
      villager,
    );
    await new Promise((done) => setTimeout(done, 250));
    opened = await page.evaluate(() => window.__vf.talk());
  }
  if (!opened) throw new Error('trade: E did not open a villager panel');

  const panel = await page.evaluate(() => window.__vf.panel());
  if (!panel || !panel.canTrade) throw new Error(`trade: panel not ready (${JSON.stringify(panel)})`);

  // The panel must hold the player still: hold W and check the position.
  const before = await page.evaluate(() => window.__vf.info());
  await page.evaluate(() => window.__vf.press('KeyW', true));
  await new Promise((done) => setTimeout(done, 400));
  await page.evaluate(() => window.__vf.press('KeyW', false));
  const after = await page.evaluate(() => window.__vf.info());
  const moved = Math.hypot(after.x - before.x, after.z - before.z);
  if (moved > 0.05) throw new Error(`trade: the player moved ${moved.toFixed(2)} with the panel open`);

  const logsBefore = await page.evaluate(() => window.__vf.inventoryCount('block:timber'));
  const blanketsBefore = await page.evaluate(() => window.__vf.inventoryCount('block:blanket_rose'));
  const traded = await page.evaluate(() => window.__vf.tradeYes());
  if (!traded) throw new Error('trade: the yes button did not fire');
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
