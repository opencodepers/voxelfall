/**
 * Chest steps: craft a chest, place it, move a stack in with a shift-click,
 * take exactly one item back with a click, save, reload and read the same
 * contents back. A second chest elsewhere must stay empty, which proves the
 * contents are keyed by block position.
 */

const PLANKS = 'block:planks';

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** Fill the crafting grid with the chest recipe and press craft. */
export async function stepCraftChest(page) {
  const spawn = await page.evaluate(() => window.__vf.spawn());
  await page.evaluate((q) => window.__vf.teleport(q.x, q.y + 1, q.z), spawn);
  await page.evaluate((q) => window.__vf.settle(Math.floor(q.x), Math.floor(q.z), 2), spawn);
  await page.evaluate(() => window.__vf.setInventory([{ itemId: 'block:planks', count: 8 }]));
  const before = await page.evaluate(() => window.__vf.inventoryCount('block:chest'));
  await page.evaluate(() => window.__vf.openInventory(true, 3));
  await wait(400);
  // Shape PPP / P P / PPP: all eight cells but the centre.
  await page.evaluate(
    (id) =>
      window.__vf.setCrafting(
        Array.from({ length: 9 }, (_, index) => (index === 4 ? null : { itemId: id, count: 1 })),
      ),
    PLANKS,
  );
  await wait(300);
  const crafted = await page.evaluate(() => window.__vf.craft());
  await page.evaluate(() => window.__vf.openInventory(false));
  const after = await page.evaluate(() => window.__vf.inventoryCount('block:chest'));
  if (!crafted || after <= before) throw new Error(`chest step 1: craft did nothing (chests ${before} -> ${after})`);
  console.log(`[chest] step 1 craft: chests ${before} -> ${after}`);
  return after;
}

/** Aim at the ground, place, then poll for the block instead of trusting place(). */
async function placeOneChest(page, avoid = []) {
  const info = await page.evaluate(() => window.__vf.info());
  await page.evaluate(() => window.__vf.setInventory([{ itemId: 'block:chest', count: 1 }]));
  await page.evaluate(() => window.__vf.select(0));
  // Pick the nearest solid ground cell ahead, so the aim always has a face.
  let cell = null;
  for (const drop of [1, 2, 3]) {
    await page.evaluate(
      (p) => window.__vf.aimAt(Math.floor(p.x), Math.floor(p.y) - 1, Math.floor(p.z)),
      { x: info.x, y: info.y - (drop - 1), z: info.z + drop },
    );
    await wait(250);
    const probe = await page.evaluate(() => window.__vf.target());
    const candidate = probe?.stored?.adjacent ?? null;
    if (!candidate) continue;
    const at = await page.evaluate((c) => window.__vf.blockAt(c.x, c.y, c.z), candidate);
    // The cell must be air and clear of the player's own body.
    const clear = Math.hypot(candidate.x + 0.5 - info.x, candidate.z + 0.5 - info.z) >= 1.4;
    if (at === null && clear) {
      cell = candidate;
      break;
    }
  }
  console.log(`[chest] place: aimed cell ${cell ? `${cell.x},${cell.y},${cell.z}` : 'none'}`);
  const placed = await page.evaluate(() => window.__vf.place());
  // A chest already known must not answer for the new one.
  const isAvoid = (c) => avoid.some((a) => a.x === c.x && a.y === c.y && a.z === c.z);
  // The block appears in the world on a later frame, so poll up to 2 s.
  const deadline = Date.now() + 2000;
  const near = (p) => window.__vf.findBlocks(['chest'], Math.floor(p.x), Math.floor(p.z), 4);
  let found = [];
  while (Date.now() < deadline && found.length === 0) {
    await wait(100);
    found = (await page.evaluate(near, info)).filter((c) => !isAvoid(c));
  }
  let where = found[0] ?? null;
  if (!where && cell) {
    const at = await page.evaluate((c) => window.__vf.blockAt(c.x, c.y, c.z), cell);
    if (at === 'chest') where = cell;
  }
  console.log(
    `[chest] place: place() ${placed}, target cell ${cell ? `${cell.x},${cell.y},${cell.z}` : 'none'}, found ${where ? `${where.x},${where.y},${where.z}` : 'none'}`,
  );
  if (!where) {
    const store = await page.evaluate(() => window.__vf.chestList?.() ?? 'no hook');
    throw new Error(`chest step 2: no chest block after placing (store ${JSON.stringify(store)})`);
  }
  return { x: where.x, y: where.y, z: where.z };
}

/** Step 2: place the chest in the house area at the spawn glade. */
export async function stepPlaceChest(page) {
  const cell = await placeOneChest(page);
  console.log(`[chest] step 2 place: chest at ${cell.x},${cell.y},${cell.z}`);
  return cell;
}

/** Step 3: shift-click a hotbar stack in, then click one item back out. */
export async function stepMoveItems(page, cell) {
  await page.evaluate(() =>
    window.__vf.setInventory([
      { itemId: 'block:torch', count: 3 },
      { itemId: 'block:timber', count: 5 },
    ]),
  );
  await page.evaluate((c) => window.__vf.openChest(c.x, c.y, c.z), cell);
  await wait(300);

  const hotbarCell = '.vf-chest [data-chest-hotbar] [data-chest-slot="0"]';
  const chestCell = '.vf-chest [data-chest-grid] [data-chest-slot="0"]';
  const held = await page.evaluate(() => window.__vf.inventorySlots().slice(0, 9));

  // Shift-click: the whole stack leaves the hotbar for the chest.
  await page.click(hotbarCell, { modifiers: ['Shift'] });
  await wait(250);
  let contents = await page.evaluate((c) => window.__vf.chestAt(c.x, c.y, c.z), cell);
  const inChest = contents[0];
  console.log(`[chest] step 3 shift-click: hotbar ${JSON.stringify(held)} -> chest slot 0 ${JSON.stringify(inChest)}`);
  if (!inChest) throw new Error(`chest step 3: shift-click left the chest empty (${JSON.stringify(contents)})`);
  const heldCount = inChest.count;

  // One click on the chest slot takes exactly one item back.
  await page.click(chestCell);
  await wait(250);
  contents = await page.evaluate((c) => window.__vf.chestAt(c.x, c.y, c.z), cell);
  const after = contents[0];
  const back = await page.evaluate((id) => window.__vf.inventoryCount(id), inChest.itemId);
  console.log(
    `[chest] step 3 click one: chest slot 0 ${heldCount} -> ${after ? after.count : 0}, hotbar ${inChest.itemId} now ${back}`,
  );
  if (!after || after.count !== heldCount - 1) {
    throw new Error(`chest step 3: a click took ${heldCount - (after ? after.count : 0)} items, want 1`);
  }
  await page.evaluate(() => window.__vf.closePanel());
  return { itemId: inChest.itemId, count: after.count, cell };
}

/** Step 4: save the world with the chest contents in it. */
export async function stepSaveChest(page) {
  await page.evaluate(async () => {
    await window.__vf.save();
  });
  const saved = await page.evaluate(() => {
    const raw = localStorage.getItem('voxelfall:world:v2');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return { bytes: raw.length, chests: parsed.chests ?? null };
  });
  if (!saved) throw new Error('chest step 4: no save in localStorage');
  console.log(`[chest] step 4 save: ${saved.bytes} bytes, chest keys ${Object.keys(saved.chests ?? {}).join(' | ')}`);
  return saved;
}

/** Step 5: reload and read the chest back. */
export async function stepReloadChest(page, cell, moved) {
  const started = Date.now();
  await page.reload({ waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => Boolean(window.__vf), { timeout: 60000 });
  await page.waitForFunction(
    () => {
      const button = document.querySelector('[data-action="continue"]');
      return Boolean(button && !button.hasAttribute('hidden'));
    },
    { timeout: 60000 },
  );
  await page.click('[data-action="continue"]');
  await page.waitForFunction(() => window.__vf && window.__vf.ready(), { timeout: 300000 });
  console.log(`[chest] step 5 reload took ${((Date.now() - started) / 1000).toFixed(1)} s`);

  await page.evaluate((c) => window.__vf.settle(c.x, c.z, 2), cell);
  const contents = await page.evaluate((c) => window.__vf.chestAt(c.x, c.y, c.z), cell);
  const stacks = contents.filter((slot) => slot !== null);
  console.log(`[chest] step 5 contents after reload at ${cell.x},${cell.y},${cell.z}: ${JSON.stringify(stacks)}`);
  const same = stacks.find((slot) => slot.itemId === moved.itemId);
  if (!same) throw new Error(`chest step 5: ${moved.itemId} is gone after the reload`);
  if (same.count !== moved.count) {
    throw new Error(`chest step 5: ${moved.itemId} is ${same.count} after the reload, was ${moved.count}`);
  }
  return stacks;
}

/** Step 6: a second chest elsewhere stays empty. */
export async function stepSecondChest(page, cell, moved) {
  // The spawn glade is flat and cleared, so a second chest can stand there.
  const spawn = await page.evaluate(() => window.__vf.spawn());
  await page.evaluate((p) => window.__vf.teleport(p.x + 2, p.y + 1, p.z + 2), spawn);
  await page.evaluate((p) => window.__vf.settle(Math.floor(p.x) + 2, Math.floor(p.z) + 2, 2), spawn);
  await wait(400);
  const second = await placeOneChest(page, [cell]);
  const contents = await page.evaluate((c) => window.__vf.chestAt(c.x, c.y, c.z), second);
  const stacks = contents.filter((slot) => slot !== null);
  console.log(
    `[chest] step 6 second chest at ${second.x},${second.y},${second.z}: ${stacks.length} stacks (${JSON.stringify(stacks.map((s) => s.itemId))}), first at ${cell.x},${cell.y},${cell.z} holds ${moved.itemId}`,
  );
  if (stacks.length !== 0) throw new Error(`chest step 6: the second chest is not empty (${JSON.stringify(stacks)})`);
  return stacks;
}
