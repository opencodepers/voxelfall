/**
 * Crafting rules check: the recipe data is valid, a pickaxe shape fits only
 * 3x3, crafting takes ingredients and gives the result, and the tool tiers
 * give the break times and drops from the brief.
 *
 * Usage: node tools/check/crafting.mjs
 */

import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
mkdirSync(join(root, '.check'), { recursive: true });

const bundle = join(root, '.check/crafting-bundle.mjs');
await build({
  entryPoints: [join(here, 'crafting-entry.ts')],
  outfile: bundle,
  bundle: true,
  format: 'esm',
  platform: 'node',
  logLevel: 'error',
});

const m = await import(`${bundle}?t=${Date.now()}`);
const failures = [];

const assert = (ok, label, detail = '') => {
  if (!ok) failures.push(`${label}${detail ? ` (${detail})` : ''}`);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` — ${detail}` : ''}`);
};

const errors = m.checkRecipes();
assert(errors.length === 0, 'recipe shapes are valid', errors.join('; '));
assert(m.SHAPED_RECIPES.length === 13, 'recipe count is 13', String(m.SHAPED_RECIPES.length));

const block = (name) => m.DEFAULT_BLOCKS.find((entry) => entry.name === name);
const stone = block('stone');
const coal = block('coal');
const ferrite = block('ferrite');
const hand = null;
const woodPick = { kind: 'pick', tier: 1 };
const stonePick = { kind: 'pick', tier: 2 };

const handTime = m.miningSeconds(stone, hand);
const woodTime = m.miningSeconds(stone, woodPick);
const stoneTime = m.miningSeconds(stone, stonePick);
assert(Math.abs(handTime - 1.8) < 1e-9, 'stone with a hand takes 1.8 s', handTime.toFixed(2));
assert(Math.abs(woodTime - 0.9) < 1e-9, 'stone with a wood pick takes 0.9 s (2x)', woodTime.toFixed(2));
assert(Math.abs(stoneTime - 0.45) < 1e-9, 'stone with a stone pick takes 0.45 s (4x)', stoneTime.toFixed(2));

assert(!m.canHarvest(stone, hand), 'a hand cannot harvest stone');
assert(!m.canHarvest(stone, { kind: 'axe', tier: 2 }), 'an axe cannot harvest stone');
assert(m.canHarvest(stone, woodPick), 'a wood pick can harvest stone');
assert(m.canHarvest(stone, stonePick), 'a stone pick can harvest stone');
assert(m.dropFor(stone) === 'block:stone', 'stone drops stone');

assert(m.canHarvest(coal, woodPick) && m.dropFor(coal) === 'coal', 'wood pick drops coal');
assert(!m.canHarvest(ferrite, woodPick), 'wood pick cannot harvest iron ore');
assert(m.canHarvest(ferrite, stonePick) && m.dropFor(ferrite) === 'iron', 'stone pick drops iron');

const grid = new m.CraftingGrid();
grid.setSize(2);
const model = m.createStartingInventory();
const planks = (index) => {
  grid.slots[index] = { itemId: 'block:planks', count: 1 };
};
// A 3-wide pickaxe does not fit 2x2.
planks(0);
planks(1);
planks(2);
grid.slots[4] = { itemId: 'stick', count: 1 };
grid.slots[7] = { itemId: 'stick', count: 1 };
assert(grid.result() === null, 'the pickaxe shape does not fit 2x2');

grid.setSize(3);
const found = grid.result();
assert(found?.recipe.id === 'wood_pick', 'the 3x3 pickaxe shape gives a wood pick', found?.recipe.id ?? 'none');
const before = model.count('wood_pick');
const made = grid.craft(model);
assert(made && model.count('wood_pick') === before + 1, 'crafting puts the pick in the inventory');
assert(grid.slots.every((slot) => slot === null), 'crafting takes one of every ingredient');

const table = block('crafting_table');
assert(Boolean(table) && table.tool === 'axe', 'crafting table is a placeable wood block');
assert(m.SHAPED_RECIPES.filter((recipe) => recipe.table).length === 9, 'the 3-wide recipes need a table');

if (failures.length > 0) {
  console.error(`\n${failures.length} failed`);
  process.exitCode = 1;
} else {
  console.log('\ncrafting: all checks passed');
}
