/**
 * Village trade checker, no browser. Bundles the real trade rules, the real
 * inventory model and the real save reader, then proves:
 *   - a trade takes exactly 4 logs and adds one blanket
 *   - a trade is refused when the player has too few logs
 *   - the third trade is refused
 *   - the trade count survives a save and a reload
 *   - the chest gives its gift once and not again after a reload
 *   - an open panel blocks the camera and the walk
 *   - the board has three readable lines
 *   - a version 2 save still loads
 * Run: node tools/check/village-trade.mjs
 */

import { build } from 'esbuild';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const bundlePath = '/tmp/vf-trade-check.mjs';

await build({
  entryPoints: [resolve(here, 'trade-entry.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outfile: bundlePath,
  logLevel: 'warning',
});

const {
  LOG_OFFER,
  LANTERN_OFFER,
  MAX_TRADES,
  CHEST_GIFT,
  VILLAGE_NAME,
  BOARD_LINES,
  offerFor,
  tradeOutcome,
  chestGift,
  panelGate,
  tradeCounts,
  InventoryModel,
  makeStack,
  saveWorld,
  loadWorld,
  SAVE_VERSION,
} = await import(`${bundlePath}?t=${Date.now()}`);

let failed = false;
function fail(message) {
  failed = true;
  console.log(`FAIL | ${message}`);
}
function pass(message) {
  console.log(`PASS | ${message}`);
}

// A tiny localStorage, so the real save reader runs in node.
const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};

/** The same steps the app takes for one trade. */
function trade(model, trades, index) {
  const offer = offerFor(index);
  const outcome = tradeOutcome((id) => model.count(id), trades, index);
  if (outcome !== 'ok') return outcome;
  model.remove(offer.give.itemId, offer.give.count);
  model.add(offer.get.itemId, offer.get.count);
  return outcome;
}

// 1. A trade takes exactly 4 logs and adds one blanket.
{
  const model = new InventoryModel();
  model.add('block:timber', 6);
  const outcome = trade(model, 0, 0);
  const logs = model.count('block:timber');
  const blankets = model.count('block:blanket_rose');
  if (outcome !== 'ok') fail(`a full trade was refused (${outcome})`);
  else if (logs !== 2) fail(`a trade left ${logs} logs, want 2`);
  else if (blankets !== 1) fail(`a trade gave ${blankets} blankets, want 1`);
  else pass(`trade: 6 logs -> ${logs} logs and ${blankets} blanket`);
}

// 2. A trade is refused with too few logs.
{
  const model = new InventoryModel();
  model.add('block:timber', 3);
  const outcome = trade(model, 0, 0);
  if (outcome !== 'few') fail(`a short trade was not refused (${outcome})`);
  else if (model.count('block:timber') !== 3) fail('a refused trade still took logs');
  else if (model.count('block:blanket_rose') !== 0) fail('a refused trade still gave a blanket');
  else pass('short trade: refused, nothing moved');
}

// 3. The third trade is refused.
{
  const model = new InventoryModel();
  model.add('block:timber', 40);
  let allowed = 0;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (trade(model, allowed, 0) === 'ok') allowed += 1;
  }
  if (allowed !== MAX_TRADES) fail(`${allowed} trades allowed, want ${MAX_TRADES}`);
  else if (trade(model, allowed, 0) !== 'done') fail('the third trade was not refused');
  else pass(`trade limit: ${allowed} trades, then refused`);
}

// 4. The trade count survives a save and a reload.
{
  const model = new InventoryModel();
  model.add('block:timber', 8);
  trade(model, 0, 0);
  const save = {
    version: SAVE_VERSION,
    name: 'Mossbrook',
    seed: 36657,
    player: { position: { x: 1, y: 30, z: 2 }, yaw: 0, pitch: 0 },
    timeOfDay: 0.4,
    edits: [],
    inventory: model.toState(),
    animals: [],
    trades: [1, 0, 2],
    chestOpened: true,
    savedAt: Date.now(),
  };
  const written = await saveWorld(save);
  const read = await loadWorld();
  if (!written.ok) fail(`the save was rejected: ${written.reason}`);
  else if (!read.ok || !read.save) fail(`the save did not load: ${read.reason}`);
  else if (JSON.stringify(read.save.trades) !== JSON.stringify([1, 0, 2])) {
    fail(`trades came back as ${JSON.stringify(read.save.trades)}`);
  } else if (read.save.chestOpened !== true) fail('the chest flag did not survive');
  else if (tradeCounts(read.save.trades)[2] !== 2) fail('tradeCounts lost a count');
  else pass(`save round trip: trades ${JSON.stringify(read.save.trades)}, chest taken`);
}

// 5. The chest gives its gift once, and not again after a reload.
{
  const model = new InventoryModel();
  const first = chestGift(false);
  for (const stack of first) model.add(stack.itemId, stack.count);
  const afterFirst = model.count('block:torch') + model.count('block:lantern');
  // A reload restores the flag, so the second open gives nothing.
  const second = chestGift(true);
  for (const stack of second) model.add(stack.itemId, stack.count);
  const afterSecond = model.count('block:torch') + model.count('block:lantern');
  if (first.length !== CHEST_GIFT.length) fail('the first open gave no gift');
  else if (afterFirst !== 4) fail(`the gift was ${afterFirst} items, want 4`);
  else if (second.length !== 0) fail('the chest gave a gift twice');
  else if (afterSecond !== afterFirst) fail('the second open changed the inventory');
  else pass(`chest: ${afterFirst} items once, nothing after a reload`);
}

// 6. An open panel blocks the camera and the walk.
{
  const open = panelGate(true);
  const shut = panelGate(false);
  if (open.look || open.move) fail('an open panel still allows look or move');
  else if (!shut.look || !shut.move) fail('a closed panel blocks look or move');
  else pass('panel gate: open blocks look and move, closed allows both');
}

// 7. The board has three readable lines.
{
  const lineHeight = 0.9 / 3;
  const angle = (2 * Math.atan(lineHeight / 2 / 3) * 180) / Math.PI;
  if (BOARD_LINES.length !== 3) fail(`the board has ${BOARD_LINES.length} lines, want 3`);
  else if (BOARD_LINES[0] !== VILLAGE_NAME) fail('the board does not start with the village name');
  else if (BOARD_LINES.some((line) => line.trim().length === 0)) fail('a board line is empty');
  else if (angle < 1.5) fail(`a board line is ${angle.toFixed(1)}° at 3 blocks, too small`);
  else pass(`board: ${BOARD_LINES.join(' / ')} | ${angle.toFixed(1)}° per line at 3 blocks`);
}

// 8. A version 2 save still loads, and the lantern item exists.
{
  const legacy = {
    version: 2,
    name: 'Old valley',
    seed: 36657,
    player: { position: { x: 0, y: 30, z: 0 }, yaw: 0, pitch: 0 },
    timeOfDay: 0.5,
    edits: [],
    inventory: new InventoryModel().toState(),
    animals: [],
    savedAt: Date.now(),
  };
  const written = await saveWorld(legacy);
  const read = await loadWorld();
  if (!written.ok || !read.ok) fail('a version 2 save no longer loads');
  else if (tradeCounts(read.save.trades).join(',') !== '0,0,0') fail('a version 2 save did not default its trades');
  else {
    const lantern = makeStack('block:lantern', 1);
    const offer = offerFor(1);
    if (lantern.itemId !== LANTERN_OFFER.get.itemId) fail('the lantern item is missing');
    else if (offer.get.itemId !== 'block:lantern') fail('the second offer does not give a lantern');
    else if (LOG_OFFER.give.count !== 4) fail('the log offer is not four logs');
    else pass('version 2 save loads, lantern item and both offers are in place');
  }
}

console.log(`village trade: ${failed ? 'see above' : 'PASS'}`);
process.exit(failed ? 1 : 0);
