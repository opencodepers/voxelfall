/**
 * Camera and inventory helpers for the play-through.
 *
 * The game ray is only 5.5 blocks and leaves can hide a trunk, so each aim
 * tries a few stand points and accepts one where the game's own stored target
 * is the wanted block. No helper casts its own ray: every check reads the
 * frame loop's target.
 */

import { frames } from './harness.mjs';

/**
 * Stand in front of an exposed face and aim until the game's target is the
 * block. Stand points inside leaves or ground are skipped, and the cell in
 * front of the face must be air, so the ray cannot hit foliage on the way.
 */
export async function aimAtBlock(page, block, options = {}) {
  const distances = options.distances ?? [1.6, 2.2, 3.0];
  const faces = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 0, 1],
    [0, 0, -1],
    [0, 1, 0],
    [0, -1, 0],
  ];
  for (const [nx, ny, nz] of faces) {
    const eyeY = block.y + 0.5 + ny * 0.45;
    for (const distance of distances) {
      const stand = {
        x: block.x + 0.5 + nx * distance,
        y: eyeY - 1.62,
        z: block.z + 0.5 + nz * distance,
      };
      const clear = await page.evaluate(
        (q) => {
          const eye = { x: Math.floor(q.stand.x), y: Math.floor(q.stand.y + 1.62), z: Math.floor(q.stand.z) };
          const front = { x: q.block.x + q.n[0], y: q.block.y + q.n[1], z: q.block.z + q.n[2] };
          return window.__vf.blockAt(eye.x, eye.y, eye.z) === null && window.__vf.blockAt(front.x, front.y, front.z) === null;
        },
        { stand, block, n: [nx, ny, nz] },
      );
      if (!clear) continue;
      await page.evaluate(
        (q) => {
          window.__vf.teleport(q.stand.x, q.stand.y, q.stand.z);
          window.__vf.aimAt(q.block.x, q.block.y, q.block.z);
        },
        { stand, block },
      );
      await frames(page, 2);
      const target = await page.evaluate(() => window.__vf.target());
      const hit = target?.stored?.block;
      if (hit && hit.x === block.x && hit.y === block.y && hit.z === block.z) {
        return target;
      }
    }
  }
  return null;
}

/** Aim down and forward at the ground, and return the live target. */
export async function aimAtGround(page, ahead = 2.5) {
  const info = await page.evaluate(() => window.__vf.info());
  const x = Math.floor(info.x - Math.sin(info.yaw) * ahead);
  const z = Math.floor(info.z - Math.cos(info.yaw) * ahead);
  const y = await page.evaluate((q) => window.__vf.surface(q.x, q.z), { x, z });
  await page.evaluate((q) => window.__vf.aimAt(q.x, q.y, q.z), { x, y, z });
  await frames(page, 2);
  return page.evaluate(() => window.__vf.target());
}

/** Shift-click the first stack of an item into the hotbar. */
export async function moveToHotbar(page, itemId) {
  return page.evaluate((id) => {
    if (!document.querySelector('.vf-panel--inventory')) window.__vf.openInventory(true);
    const click = (slot, shift) =>
      document
        .querySelector(`.vf-inv__cell[data-slot="${slot}"]`)
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: shift }));
    let slots = window.__vf.inventorySlots();
    let at = slots.indexOf(id);
    if (at < 0) return -2;
    if (at < 9) return at;
    // A full hotbar needs one free cell before a shift-click can land.
    if (slots.slice(0, 9).every(Boolean)) {
      const spare = slots.slice(0, 9).findIndex((stack, index) => stack && index !== 0);
      if (spare < 0) return -3;
      click(spare, true);
      slots = window.__vf.inventorySlots();
      at = slots.indexOf(id);
      if (at < 0) return -2;
    }
    click(at, true);
    return window.__vf.inventorySlots().indexOf(id);
  }, itemId);
}
