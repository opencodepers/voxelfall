/**
 * Cold-start steps from the title to the wooden pickaxe.
 * Every step prints the camera and the game's stored target, then saves a
 * screenshot under shots/playthrough/.
 */

import { assert, frames, mineUntilGone, newWorld, shot, sleep } from './harness.mjs';
import { aimAtBlock } from './aim.mjs';

export async function stepTitle(page) {
  const menu = await page.evaluate(() => Boolean(document.querySelector('.vf-menu')));
  await assert(page, menu, 'the title screen is not shown');
  await assert(page, (await page.evaluate(() => window.__vf.mode())) === 'menu', 'mode is not menu');
  await shot(page, 'title', '01-title');
}

export async function stepNewWorld(page) {
  await newWorld(page, '36657');
  const seed = await page.evaluate(() => window.__vf.seed());
  await assert(page, seed === 36657, `seed is ${seed}, not 36657`);
  await assert(page, (await page.evaluate(() => window.__vf.mode())) === 'playing', 'world is not playing');
  await shot(page, 'new world', '02-new-world');
}

export async function stepLook(page) {
  await page.mouse.click(400, 225);
  await sleep(400);
  const locked = await page.evaluate(() => window.__vf.locked());
  await assert(page, locked, 'the canvas did not take pointer lock on a click');
  const info = await page.evaluate(() => window.__vf.info());
  await page.evaluate((yaw) => window.__vf.look(yaw + 0.45, -0.28), info.yaw);
  await frames(page, 3);
  const target = await page.evaluate(() => window.__vf.target());
  await assert(page, target !== null, 'no camera state after look');
  await assert(
    page,
    Math.abs(target.yaw - (info.yaw + 0.45)) < 0.01 && Math.abs(target.pitch + 0.28) < 0.01,
    'look did not change yaw and pitch',
  );
  await shot(page, 'look', '03-look');
}

export async function stepWalk(page) {
  const before = await page.evaluate(() => window.__vf.info());
  await page.keyboard.down('KeyW');
  await sleep(900);
  await page.keyboard.up('KeyW');
  await frames(page, 3);
  const after = await page.evaluate(() => window.__vf.info());
  const moved = Math.hypot(after.x - before.x, after.z - before.z);
  await assert(page, moved > 0.5, `player did not walk (moved ${moved.toFixed(2)})`);
  await shot(page, 'walk', '04-walk');
}

export async function stepMineLog(page) {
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
  await assert(page, logs.length > 0, 'no tree trunk found within 40 blocks');
  let log = null;
  for (const candidate of logs.slice(0, 6)) {
    if (await aimAtBlock(page, candidate)) {
      log = candidate;
      break;
    }
  }
  await assert(page, log !== null, 'no log with a clear line inside the 5.5 reach');
  const before = await page.evaluate(() => window.__vf.inventoryCount('block:timber'));
  await page.evaluate(() => window.__vf.select(1));
  const gone = await mineUntilGone(page, log);
  await frames(page, 3);
  const left = await page.evaluate((q) => window.__vf.blockAt(q.x, q.y, q.z), log);
  const gained = (await page.evaluate(() => window.__vf.inventoryCount('block:timber'))) - before;
  await assert(page, gone && left === null, `log ${JSON.stringify(log)} was not mined`);
  await assert(page, gained >= 1, 'mined log did not enter the inventory');
  await shot(page, 'mine logs', '05-mine-logs');
  return log;
}

export async function stepOpenInventory(page) {
  await page.keyboard.press('KeyE');
  await sleep(400);
  const open = await page.evaluate(() => Boolean(document.querySelector('.vf-panel--inventory')));
  await assert(page, open, 'inventory did not open on E');
  await shot(page, 'open inventory', '06-inventory');
}

export async function craftGrid(page, cells, expected, before, label, name) {
  const made = await page.evaluate((grid) => {
    window.__vf.setCrafting(grid);
    return window.__vf.craft();
  }, cells);
  await assert(page, made, `crafting ${label} was rejected`);
  await sleep(250);
  const after = await page.evaluate((id) => window.__vf.inventoryCount(id), expected);
  await assert(page, after > before, `${label} count did not rise (${before} -> ${after})`);
  await shot(page, label, name);
  return after;
}

export async function stepPlanks(page) {
  const before = await page.evaluate(() => window.__vf.inventoryCount('block:planks'));
  await craftGrid(
    page,
    [{ itemId: 'block:timber', count: 1 }, null, null, null],
    'block:planks',
    before,
    'planks',
    '07-planks',
  );
}

export async function stepSticks(page) {
  const before = await page.evaluate(() => window.__vf.inventoryCount('stick'));
  await craftGrid(
    page,
    [
      { itemId: 'block:planks', count: 1 },
      null,
      null,
      { itemId: 'block:planks', count: 1 },
    ],
    'stick',
    before,
    'sticks',
    '08-sticks',
  );
}

export async function stepTable(page) {
  const before = await page.evaluate(() => window.__vf.inventoryCount('block:crafting_table'));
  await craftGrid(
    page,
    [
      { itemId: 'block:planks', count: 1 },
      { itemId: 'block:planks', count: 1 },
      null,
      { itemId: 'block:planks', count: 1 },
      { itemId: 'block:planks', count: 1 },
    ],
    'block:crafting_table',
    before,
    'crafting table',
    '09-crafting-table',
  );
}

export async function stepPick(page) {
  const before = await page.evaluate(() => window.__vf.inventoryCount('wood_pick'));
  await page.evaluate(() => window.__vf.openInventory(true, 3));
  await sleep(250);
  await craftGrid(
    page,
    [
      { itemId: 'block:planks', count: 1 },
      { itemId: 'block:planks', count: 1 },
      { itemId: 'block:planks', count: 1 },
      null,
      { itemId: 'stick', count: 1 },
      null,
      null,
      { itemId: 'stick', count: 1 },
      null,
    ],
    'wood_pick',
    before,
    'wooden pickaxe',
    '10-wood-pick',
  );
  await page.keyboard.press('Escape');
  await frames(page, 4);
  // The live target must be fresh right after the UI closes: the frame loop
  // re-casts from the current eye and look every frame.
  const target = await page.evaluate(() => window.__vf.target());
  await assert(page, target !== null, 'no target after closing the inventory');
  await assert(page, target.stored === null || target.inside, 'stored target is outside the 5.5 reach');
  if (target.stored && target.fresh) {
    await assert(
      page,
      Math.abs(target.stored.distance - target.fresh.distance) < 0.01,
      'stored target is stale after close',
    );
  }
}
