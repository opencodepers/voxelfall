/**
 * Cold-start play-through: title to reload with the save intact.
 *
 * It drives the built game through ?debug=1 in headless Chromium. Every step
 * prints the camera yaw and pitch, the look input, the ray direction and the
 * game's stored target, and writes a frame to shots/playthrough/.
 *
 * Usage: npm run build && node tools/playthrough.mjs
 */

import puppeteer from 'puppeteer';
import { launchBrowser, openGame, startServer } from './playthrough/harness.mjs';
import {
  stepLook,
  stepMineLog,
  stepNewWorld,
  stepOpenInventory,
  stepPick,
  stepPlanks,
  stepSticks,
  stepTable,
  stepTitle,
  stepWalk,
} from './playthrough/world-steps.mjs';
import {
  stepMineStone,
  stepPlaceTable,
  stepReload,
  stepSave,
  stepTorch,
} from './playthrough/place-steps.mjs';
import { stepTrade } from './playthrough/trade-steps.mjs';
import {
  stepCraftChest,
  stepMoveItems,
  stepPlaceChest,
  stepReloadChest,
  stepSaveChest,
  stepSecondChest,
} from './playthrough/chest-steps.mjs';

const port = 4198;
const startedAt = Date.now();
const server = await startServer(port);
const browser = await launchBrowser(puppeteer);
const passed = [];

try {
  const page = await openGame(browser, port);
  const step = async (name, fn) => {
    const result = await fn();
    passed.push(name);
    console.log(`PASS ${name}`);
    return result;
  };

  await step('title', () => stepTitle(page));
  await step('new world seed 36657', () => stepNewWorld(page));
  await step('look', () => stepLook(page));
  await step('walk', () => stepWalk(page));
  const log = await step('mine logs', () => stepMineLog(page));
  await step('open inventory', () => stepOpenInventory(page));
  await step('planks', () => stepPlanks(page));
  await step('sticks', () => stepSticks(page));
  await step('crafting table', () => stepTable(page));
  await step('wooden pickaxe', () => stepPick(page));
  const tableCell = await step('place table', () => stepPlaceTable(page));
  const stone = await step('mine 3 stone', () => stepMineStone(page));
  await step('torch', () => stepTorch(page));
  const save = await step('save', () => stepSave(page, { tableCell }));
  await step('reload', () => stepReload(page, { tableCell, log, stone, save }));
  await step('trade with a villager', () => stepTrade(page));
  await step('craft a chest', () => stepCraftChest(page));
  const chestCell = await step('place the chest', () => stepPlaceChest(page));
  const moved = await step('shift-click in, click one out', () => stepMoveItems(page, chestCell));
  await step('save the chest', () => stepSaveChest(page));
  await step('chest after reload', () => stepReloadChest(page, chestCell, moved));
  await step('second chest stays empty', () => stepSecondChest(page, chestCell, moved));

  console.log(`\nPlay-through passed: ${passed.join(' | ')}.`);
  console.log(`Steps ${passed.length} | total ${((Date.now() - startedAt) / 1000).toFixed(1)} s.`);
  console.log('Screenshots: shots/playthrough/');
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
