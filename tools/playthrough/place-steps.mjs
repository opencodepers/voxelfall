/**
 * Steps from placing the table to the reload: stone, torch, save and restore.
 */

import { assert, frames, mineUntilGone, shot, sleep } from './harness.mjs';
import { aimAtGround, moveToHotbar } from './aim.mjs';

export async function stepPlaceTable(page) {
  // Back to the flat spawn glade, so the ground is at the feet and not a slope.
  const spawn = await page.evaluate(() => window.__vf.spawn());
  await page.evaluate((q) => window.__vf.teleport(q.x, q.y, q.z), spawn);
  await frames(page, 2);
  await page.keyboard.press('KeyE');
  await sleep(400);
  const slot = await moveToHotbar(page, 'block:crafting_table');
  await assert(page, slot >= 0, `crafting table could not move to the hotbar (${slot})`);
  await page.keyboard.press('Escape');
  await frames(page, 4);
  await assert(page, await page.evaluate((s) => window.__vf.select(s), slot), 'hotbar slot select failed');
  const target = await aimAtGround(page, 2.6);
  await assert(page, target?.stored !== null && target?.stored !== undefined, 'no ground target to place on');
  const cell = target.stored.adjacent;
  const before = await page.evaluate((c) => window.__vf.blockAt(c.x, c.y, c.z), cell);
  await assert(page, before === null, `place cell ${JSON.stringify(cell)} is ${before}, not air`);
  await page.evaluate(() => window.__vf.place());
  await sleep(600);
  const placed = await page.evaluate((c) => window.__vf.blockAt(c.x, c.y, c.z), cell);
  await assert(page, placed === 'crafting_table', `table not at ${JSON.stringify(cell)} (${placed})`);
  await shot(page, 'place table', '11-place-table');
  return cell;
}

export async function stepMineStone(page) {
  await page.evaluate(() => window.__vf.select(0));
  const spawn = await page.evaluate(() => window.__vf.spawn());
  const x = Math.floor(spawn.x) + 2;
  const z = Math.floor(spawn.z);
  await page.evaluate((q) => window.__vf.settle(q.x, q.z, 1), { x, z });
  const surface = await page.evaluate((q) => window.__vf.surface(q.x, q.z), { x, z });
  const mined = [];
  // Dig straight down with the pick until three stone blocks are gone. The
  // shaft is one column, so each block is aimed from the top face.
  for (let depth = 0; depth < 16 && mined.length < 3; depth += 1) {
    const y = surface - depth;
    const name = await page.evaluate((q) => window.__vf.blockAt(q.x, q.y, q.z), { x, y, z });
    if (name === null) continue;
    await page.evaluate(
      (q) => {
        window.__vf.teleport(q.x + 0.5, q.y + 1, q.z + 0.5);
        window.__vf.look(0, -Math.PI / 2 + 0.01);
      },
      { x, y, z },
    );
    await frames(page, 2);
    const target = await page.evaluate(() => window.__vf.target());
    const hit = target?.stored?.block;
    await assert(
      page,
      hit && hit.x === x && hit.y === y && hit.z === z,
      `pickaxe is not pointed at the block below (${JSON.stringify(hit)} vs ${x},${y},${z})`,
    );
    const gone = await mineUntilGone(page, { x, y, z });
    await assert(page, gone, `block ${name} at ${x},${y},${z} did not break`);
    if (name === 'stone') mined.push({ x, y, z });
  }
  await assert(page, mined.length === 3, `mined ${mined.length} of 3 stone blocks`);
  await shot(page, 'mine 3 stone', '12-mine-stone');
  return mined;
}

export async function stepTorch(page) {
  const before = await page.evaluate(() => window.__vf.inventoryCount('block:torch'));
  await page.evaluate(() => window.__vf.openInventory(true, 2));
  await sleep(250);
  const made = await page.evaluate(() => {
    window.__vf.setCrafting([
      { itemId: 'coal', count: 1 },
      null,
      null,
      { itemId: 'stick', count: 1 },
    ]);
    return window.__vf.craft();
  });
  await assert(page, made, 'torch recipe was rejected');
  await sleep(250);
  const after = await page.evaluate(() => window.__vf.inventoryCount('block:torch'));
  await assert(page, after > before, `torch count did not rise (${before} -> ${after})`);
  await page.keyboard.press('Escape');
  await frames(page, 3);
  await shot(page, 'torch', '13-torch');
}

export async function stepSave(page, context) {
  const saved = await page.evaluate(async () => {
    const size = await window.__vf.save();
    const raw = localStorage.getItem('voxelfall:world:v2');
    return { size, save: raw ? JSON.parse(raw) : null };
  });
  await assert(page, saved.size !== null && saved.size.bytes > 0, 'save reported no bytes');
  await assert(page, saved.save !== null, 'no world save in localStorage');
  const edits = new Map(saved.save.edits.map(([key, id]) => [key, id]));
  const key = `${context.tableCell.x},${context.tableCell.y},${context.tableCell.z}`;
  await assert(page, edits.has(key), `placed table ${key} is not in the save edits`);
  await assert(page, saved.save.seed === 36657, 'save seed is not 36657');
  await assert(page, saved.save.inventory.slots.some((s) => s?.itemId === 'block:torch'), 'save has no torches');
  await shot(page, 'save', '14-save');
  return saved.save;
}

export async function stepReload(page, context) {
  const savedPosition = context.save.player.position;
  await page.reload({ waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => Boolean(window.__vf), { timeout: 60000 });
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-action="continue"]');
    return Boolean(button && !button.hasAttribute('hidden'));
  }, { timeout: 60000 });
  await page.click('[data-action="continue"]');
  await page.waitForFunction(() => window.__vf && window.__vf.ready(), { timeout: 300000 });

  const info = await page.evaluate(() => window.__vf.info());
  await assert(page, (await page.evaluate(() => window.__vf.seed())) === 36657, 'reloaded world has the wrong seed');
  const table = await page.evaluate((c) => window.__vf.blockAt(c.x, c.y, c.z), context.tableCell);
  await assert(page, table === 'crafting_table', `placed table is gone after reload (${table})`);
  // The log may lie outside the resumed ring, so build its chunk before reading.
  await page.evaluate((q) => window.__vf.settle(q.x, q.z, 1), context.log);
  const log = await page.evaluate((q) => window.__vf.blockAt(q.x, q.y, q.z), context.log);
  await assert(page, log === null, `mined log is back after reload (${log})`);
  for (const stone of context.stone) {
    const left = await page.evaluate((q) => window.__vf.blockAt(q.x, q.y, q.z), stone);
    await assert(page, left === null, `mined stone ${JSON.stringify(stone)} is back after reload`);
  }
  const torches = await page.evaluate(() => window.__vf.inventoryCount('block:torch'));
  await assert(page, torches >= 12, `torches missing after reload (${torches})`);
  const moved = Math.hypot(info.x - savedPosition.x, info.y - savedPosition.y, info.z - savedPosition.z);
  await assert(page, moved < 3, `player did not resume at the save (${moved.toFixed(2)} blocks away)`);
  await shot(page, 'reload', '15-reload');
}
