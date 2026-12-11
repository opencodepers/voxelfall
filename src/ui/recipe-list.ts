/**
 * The recipe list beside the crafting grid. It is a guide, not a button: every
 * entry shows its output and the materials its shape needs. Rows stay compact
 * so all recipes fit without a scrollbar.
 */

import type { ItemId } from '../contracts';
import type { InventoryModel } from '../game/items';
import { itemName } from '../game/items';
import { RECIPE_KEY, SHAPED_RECIPES } from '../game/recipe-data';

export interface RecipeListOptions {
  inventory: InventoryModel;
  iconFor(itemId: ItemId): string;
}

export class RecipeList {
  readonly element: HTMLDivElement;
  private readonly inventory: InventoryModel;
  private readonly iconFor: (itemId: ItemId) => string;
  private readonly list: HTMLDivElement;

  constructor(options: RecipeListOptions) {
    this.inventory = options.inventory;
    this.iconFor = options.iconFor;
    const element = document.createElement('div');
    element.className = 'vf-recipes';
    element.innerHTML = `
      <div class="vf-craft__head"><span>Recipes</span><span data-count></span></div>
      <div class="vf-recipes__list" role="list"></div>
    `;
    const list = element.querySelector<HTMLDivElement>('.vf-recipes__list');
    if (!list) throw new Error('Recipe list markup is incomplete.');
    this.element = element;
    this.list = list;
    this.refresh(2);
  }

  refresh(size: 2 | 3): void {
    this.list.replaceChildren();
    for (const recipe of SHAPED_RECIPES) {
      this.list.append(this.row(recipe.id, recipe.output, recipe.count, recipe.table, size));
    }
    this.element.querySelector<HTMLElement>('[data-count]')!.textContent = `${SHAPED_RECIPES.length} recipes`;
  }

  private row(id: string, output: ItemId, count: number, table: boolean, size: 2 | 3): HTMLElement {
    const row = document.createElement('div');
    row.className = 'vf-recipes__row';
    row.setAttribute('role', 'listitem');
    row.dataset['recipe'] = id;

    const image = document.createElement('img');
    image.src = this.iconFor(output);
    image.alt = '';
    image.draggable = false;
    row.append(image);

    const name = document.createElement('span');
    name.className = 'vf-recipes__name';
    name.textContent = `${itemName(output)}${count > 1 ? ` ×${count}` : ''}`;
    row.append(name);

    const needs = this.needs(id);
    const ready = needs.every((entry) => entry.have >= entry.need) && (!table || size === 3);
    if (!ready) row.classList.add('is-locked');

    const note = document.createElement('span');
    note.className = 'vf-recipes__note';
    note.textContent = table && size < 3 ? 'table' : needs.map((entry) => entry.label).join(' + ');
    row.append(note);
    return row;
  }

  /** Materials for a recipe, read from the letters in its shape. */
  private needs(id: string): Array<{ label: string; have: number; need: number }> {
    const recipe = SHAPED_RECIPES.find((entry) => entry.id === id);
    if (!recipe) return [];
    const counts = new Map<string, number>();
    for (const row of recipe.shape) {
      for (const letter of row) {
        if (letter === ' ') continue;
        counts.set(letter, (counts.get(letter) ?? 0) + 1);
      }
    }
    return [...counts.entries()].map(([letter, need]) => {
      const accepted = RECIPE_KEY[letter] ?? [];
      const have = accepted.reduce((sum, itemId) => sum + this.inventory.count(itemId), 0);
      return { label: accepted[0] ? itemName(accepted[0]) : letter, have, need };
    });
  }
}
