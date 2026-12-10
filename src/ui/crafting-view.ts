/**
 * Recipe book for the inventory screen. It is a plain DOM view: the app owns
 * the inventory and calls refresh after a craft.
 */

import type { ItemId } from '../contracts';
import type { InventoryModel } from '../game/items';
import { recipeBook, type RecipeStatus } from '../game/crafting';

export interface CraftingViewOptions {
  inventory: InventoryModel;
  iconFor(itemId: ItemId): string;
  onCraft(recipeId: string): boolean;
}

export class CraftingView {
  readonly element: HTMLDivElement;
  private readonly inventory: InventoryModel;
  private readonly iconFor: (itemId: ItemId) => string;
  private readonly onCraft: (recipeId: string) => boolean;
  private readonly list: HTMLDivElement;

  constructor(options: CraftingViewOptions) {
    this.inventory = options.inventory;
    this.iconFor = options.iconFor;
    this.onCraft = options.onCraft;

    const element = document.createElement('div');
    element.className = 'vf-crafting';
    element.innerHTML = `
      <div class="vf-panel__head" style="padding:0 0 var(--vf-space-3);border-bottom:1px solid var(--vf-color-line)">
        <div>
          <h3 class="vf-panel__title" style="font-size:14px">Recipe book</h3>
          <p class="vf-setting__hint">Click a recipe to craft it.</p>
        </div>
      </div>
      <div class="vf-crafting__list" role="list" aria-label="Recipes"></div>
    `;
    const list = element.querySelector<HTMLDivElement>('.vf-crafting__list');
    if (!list) throw new Error('Crafting markup is incomplete.');
    this.list = list;
    this.element = element;
    this.refresh();
  }

  refresh(): void {
    this.list.replaceChildren();
    const entries = recipeBook(this.inventory);
    for (const entry of entries) {
      this.list.append(this.renderRecipe(entry));
    }
  }

  private renderRecipe(entry: RecipeStatus): HTMLElement {
    const row = document.createElement('div');
    row.className = 'vf-crafting__recipe';
    row.setAttribute('role', 'listitem');
    row.style.cssText = [
      'display:grid',
      'grid-template-columns:32px minmax(0,1fr) auto',
      'align-items:center',
      'gap:var(--vf-space-2)',
      'padding:var(--vf-space-2) 0',
      'border-bottom:1px solid var(--vf-color-line)',
    ].join(';');

    const icon = document.createElement('img');
    icon.src = this.iconFor(entry.recipe.output.itemId);
    icon.alt = '';
    icon.draggable = false;
    icon.style.cssText = 'width:32px;height:32px;image-rendering:pixelated';

    const text = document.createElement('div');
    text.style.minWidth = '0';
    const title = document.createElement('div');
    title.style.cssText = 'font-size:12px;font-weight:600;color:var(--vf-color-chalk)';
    title.textContent = `${entry.outputName} ×${entry.outputCount}`;
    const detail = document.createElement('div');
    detail.className = 'vf-setting__hint';
    detail.style.cssText = 'font-size:10px;line-height:1.35;margin-top:2px';
    detail.textContent = entry.ingredients
      .map((ingredient) => `${ingredient.label} ${ingredient.have}/${ingredient.need}`)
      .join(' · ');
    text.append(title, detail);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'vf-button';
    button.style.cssText = 'min-height:30px;padding:4px 8px;font-size:10px;justify-content:center;width:auto';
    button.textContent = entry.craftable ? 'Craft' : 'Need';
    button.disabled = !entry.craftable;
    button.setAttribute('aria-label', `Craft ${entry.outputName}`);
    button.addEventListener('click', () => {
      if (!this.onCraft(entry.recipe.id)) return;
      this.refresh();
    });

    row.append(icon, text, button);
    return row;
  }

  dispose(): void {
    this.element.remove();
  }
}
