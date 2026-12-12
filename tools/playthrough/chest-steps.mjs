/**
 * Chest steps: craft a chest, place it, put three stacks in, save and reload,
 * then read the contents back. Each step prints what it saw, so a failure names
 * the step that broke.
 */

const PLANKS = 'block:planks';
const CHEST = 'block:chest';

/** Fill the crafting grid with the chest recipe and press craft. */
export async function stepCraftChest(page) {
  // The chest recipe needs a crafting table in reach; the play-through placed
  // one on the spawn glade, so craft from there.
  const spawn = await page.evaluate(() => window.__vf.spawn());
  await page.evaluate((q) => window.__vf.teleport(q.x, q.y + 1, q.z), spawn);
  await page.evaluate((q) => window.__vf.settle(Math.floor(q.x), Math.floor(q.z), 2), spawn);
  await page.evaluate(() => window.__vf.setInventory([{ itemId: 'block:planks', count: 8 }]));
  const before = await page.evaluate(() => window.__vf.inventoryCount('block:chest'));
  await page.evaluate(() => window.__vf.openInventory(true, 3));
  await new Promise((done) => setTimeout(done, 400));
  // Shape PPP / P P / PPP: all eight cells but the centre.
  await page.evaluate(
    (id) =>
      window.__vf.setCrafting(
        Array.from({ length: 9 }, (_, index) => (index === 4 ? null : { itemId: id, count: 1 })),
      ),
    PLANKS,
  );
  await new Promise((done) => setTimeout(done, 300));
  const crafted = await page.evaluate(() => {
    const ready = Boolean(document.querySelector('.vf-craft__result.is-ready'));
    const held = window.__vf.inventoryCount('block:planks');
    const made = window.__vf.craft();
    return { ready, held, made };
  });
  await page.evaluate(() => window.__vf.openInventory(false));
  if (!crafted.made) {
    console.log(`[chest] step 1 diag: result ready ${crafted.ready}, planks held ${crafted.held}`);
  }
  const after = await page.evaluate(() => window.__vf.inventoryCount('block:chest'));
  if (!crafted || after <= before) throw new Error(`chest step 1: craft did nothing (chests ${before} -> ${after})`);
  console.log(`[chest] step 1 craft: chests ${before} -> ${after}`);
  return after;
}

/** Place the chest on the ground in front of the player. */
export async function stepPlaceChest(page) {
  const info = await page.evaluate(() => window.__vf.info());
  await page.evaluate(() => window.__vf.setInventory([{ itemId: 'block:chest', count: 1 }]));
  await page.evaluate(() => window.__vf.select(0));
  // Aim at the ground block one step ahead: the chest lands on top of it.
  await page.evaluate(
    (p) => window.__vf.aimAt(Math.floor(p.x), Math.floor(p.y) - 1, Math.floor(p.z) + 1),
    info,
  );
  const placed = await page.evaluate(() => window.__vf.place());
  if (!placed) throw new Error(`chest step 2: place failed at ${info.x.toFixed(1)},${info.z.toFixed(1)}`);
  // Find the chest we just placed, by block name, near the player.
  const cells = await page.evaluate(
    (i) => window.__vf.findBlocks(['chest'], Math.floor(i.x), Math.floor(i.z), 4),
    info,
  );
  if (cells.length === 0) throw new Error('chest step 2: no chest block after placing');
  const cell = cells[0];
  console.log(`[chest] step 2 place: chest at ${cell.x},${cell.y},${cell.z}`);
  return { x: cell.x, y: cell.y, z: cell.z };
}

/** Three stacks in: torches, timber and planks. */
export async function stepFillChest(page, cell) {
  // Three stacks to move: torches, timber and planks.
  await page.evaluate(() =>
    window.__vf.setInventory([
      { itemId: 'block:torch', count: 3 },
      { itemId: 'block:timber', count: 5 },
      { itemId: 'block:planks', count: 2 },
    ]),
  );
  await page.evaluate(
    (c) => window.__vf.openChest(c.x, c.y, c.z),
    cell,
  );
  const wants = [
    { itemId: 'block:torch', count: 3 },
    { itemId: 'block:timber', count: 5 },
    { itemId: 'block:planks', count: 2 },
  ];
  const slots = await page.evaluate(() => window.__vf.inventorySlots());
  console.log(`[chest] step 3 held: ${JSON.stringify(slots)}`);
  const filled = await page.evaluate(() => {
    const done = [];
    // Move the first three filled slots, whatever they are.
    const ids = window.__vf.inventorySlots();
    for (let index = 0; index < ids.length && done.length < 3; index += 1) {
      const id = ids[index];
      if (!id) continue;
      if (window.__vf.moveItem(`inv:${index}`, 'chest:0')) done.push(id);
    }
    return done;
  });
  if (filled.length !== 3) throw new Error(`chest step 3: moved ${filled.length} of 3 (${filled.join(', ')})`);
  cell.moved = filled;
  const contents = await page.evaluate((c) => window.__vf.chestAt(c.x, c.y, c.z), cell);
  const count = contents.filter((slot) => slot !== null).length;
  const has = (id) => contents.some((slot) => slot && slot.itemId === id);
  if (!has('block:torch') || !has('block:timber') || !has('block:planks')) {
    throw new Error(`chest step 3: contents ${JSON.stringify(contents)} miss a moved stack`);
  }
  console.log(`[chest] step 3 fill: ${count} stacks in, held before ${JSON.stringify(slots.slice(0, 3))}`);
  await page.evaluate(() => window.__vf.closePanel());
  return contents;
}

/** Save the world, so the reload has chest contents to carry. */
export async function stepSaveChest(page) {
  await page.evaluate(async () => {
    await window.__vf.save();
  });
  const saved = await page.evaluate(() => {
    const raw = localStorage.getItem('voxelfall:world:v2');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return { bytes: raw.length, chests: Object.keys(parsed.chests ?? {}) };
  });
  if (!saved) throw new Error('chest step 4: no save in localStorage');
  console.log(`[chest] step 4 save: ${saved.bytes} bytes, chests ${saved.chests.join(' | ')}`);
  return saved;
}

/** Reload the save and read the chest back. */
export async function stepReloadChest(page, cell) {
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
  await page.evaluate((c) => window.__vf.openChest(c.x, c.y, c.z), cell);
  const contents = await page.evaluate((c) => window.__vf.chestAt(c.x, c.y, c.z), cell);
  const stacks = contents.filter((slot) => slot !== null);
  console.log(`[chest] step 5 contents after reload: ${JSON.stringify(stacks)}`);
  const ids = stacks.map((slot) => slot.itemId);
  const want = cell.moved ?? ['block:torch', 'block:timber', 'block:planks'];
  for (const id of want) {
    if (!ids.includes(id)) throw new Error(`chest step 5: ${id} is gone after the reload (${ids.join(', ')})`);
  }
  await page.evaluate(() => window.__vf.closePanel());
  return stacks;
}
