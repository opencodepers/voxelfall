/**
 * Every shaped recipe, one entry each. A shape is three rows of three
 * characters; a space is an empty cell. Shape matters: a pickaxe needs three
 * across the top and two down the middle.
 */

import type { ItemId } from '../contracts';

export interface ShapedRecipe {
  readonly id: string;
  readonly output: ItemId;
  readonly count: number;
  readonly shape: readonly [string, string, string];
  /** True when the shape needs a 3x3 crafting table. */
  readonly table: boolean;
}

/** One letter per material, so a shape reads like the real thing. */
export const RECIPE_KEY: Readonly<Record<string, readonly ItemId[]>> = {
  P: ['block:planks'],
  S: ['stick'],
  C: ['coal'],
  R: ['block:stone'],
  L: ['block:timber', 'block:cherrylog'],
};

export const SHAPED_RECIPES: readonly ShapedRecipe[] = [
  { id: 'planks', output: 'block:planks', count: 4, table: false, shape: ['L  ', '   ', '   '] },
  { id: 'sticks', output: 'stick', count: 4, table: false, shape: ['P  ', 'P  ', '   '] },
  {
    id: 'crafting_table',
    output: 'block:crafting_table',
    count: 1,
    table: false,
    shape: ['PP ', 'PP ', '   '],
  },
  { id: 'torches', output: 'block:torch', count: 4, table: false, shape: ['C  ', 'S  ', '   '] },
  { id: 'chest', output: 'block:chest', count: 1, table: true, shape: ['PPP', 'P P', 'PPP'] },
  { id: 'wood_pick', output: 'wood_pick', count: 1, table: true, shape: ['PPP', ' S ', ' S '] },
  { id: 'wood_axe', output: 'wood_axe', count: 1, table: true, shape: ['PP ', 'PS ', ' S '] },
  { id: 'wood_shovel', output: 'wood_shovel', count: 1, table: true, shape: [' P ', ' S ', ' S '] },
  { id: 'wood_sword', output: 'wood_sword', count: 1, table: true, shape: [' P ', ' P ', ' S '] },
  { id: 'stone_pick', output: 'stone_pick', count: 1, table: true, shape: ['RRR', ' S ', ' S '] },
  { id: 'stone_axe', output: 'stone_axe', count: 1, table: true, shape: ['RR ', 'RS ', ' S '] },
  { id: 'stone_shovel', output: 'stone_shovel', count: 1, table: true, shape: [' R ', ' S ', ' S '] },
  { id: 'stone_sword', output: 'stone_sword', count: 1, table: true, shape: [' R ', ' R ', ' S '] },
];

/** Problems with the data above. Empty means every shape is valid. */
export function checkRecipes(): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const recipe of SHAPED_RECIPES) {
    if (ids.has(recipe.id)) errors.push(`${recipe.id}: duplicate id`);
    ids.add(recipe.id);
    if (recipe.shape.length !== 3) errors.push(`${recipe.id}: needs three rows`);
    for (const row of recipe.shape) {
      if (row.length !== 3) errors.push(`${recipe.id}: row "${row}" is not three cells`);
      for (const letter of row) {
        if (letter !== ' ' && !(letter in RECIPE_KEY)) errors.push(`${recipe.id}: unknown letter ${letter}`);
      }
    }
    if (!recipe.output || recipe.count < 1) errors.push(`${recipe.id}: bad output`);
  }
  return errors;
}
