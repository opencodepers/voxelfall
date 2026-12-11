/**
 * Inventory screen: the 27 + 9 grid and the recipe book. The grid module owns
 * every move, so this file only builds the panel and refreshes.
 */

import type { BlockRegistry, ItemId } from '../contracts';
import type { BuiltAtlas } from '../art/atlas';
import type { InventoryModel } from '../game/items';
import { CraftingView } from './crafting-view';
import { createIconFactory } from './item-icon';
import { icon } from './icons';
import { InventoryGrid } from './inventory-grid';

export interface InventoryViewOptions {
  atlas: BuiltAtlas;
  registry: BlockRegistry;
  inventory: InventoryModel;
  onCraft(recipeId: string): boolean;
  onChange(): void;
  onClose(): void;
}

export class InventoryView {
  readonly element: HTMLDivElement;
  private readonly grid: InventoryGrid;
  private readonly crafting: CraftingView;

  constructor(options: InventoryViewOptions) {
    const iconFor: (itemId: ItemId) => string = createIconFactory(options.atlas, options.registry);

    const element = document.createElement('div');
    element.className = 'vf-overlay vf-inventory';
    element.innerHTML = `
      <div class="vf-panel vf-panel--inventory" role="dialog" aria-modal="true" aria-labelledby="vf-inventory-title">
        <div class="vf-panel__head">
          <div>
            <h2 class="vf-panel__title" id="vf-inventory-title">Inventory</h2>
            <p class="vf-setting__hint">Mining fills the backpack. A full backpack leaves the block in the ground.</p>
          </div>
          <button class="vf-icon-button" type="button" data-close aria-label="Close inventory">${icon('close')}</button>
        </div>
        <div class="vf-panel__body">
          <div class="vf-inventory__columns">
            <div class="vf-inventory__stash"></div>
            <div class="vf-crafting__column"></div>
          </div>
        </div>
        <div class="vf-panel__foot">Click to pick up, click again to place. Shift-click moves a stack. E or Esc closes.</div>
      </div>
    `;
    this.element = element;

    const stash = element.querySelector<HTMLDivElement>('.vf-inventory__stash');
    const craftingColumn = element.querySelector<HTMLDivElement>('.vf-crafting__column');
    if (!stash || !craftingColumn) throw new Error('Inventory markup is incomplete.');

    this.grid = new InventoryGrid({
      inventory: options.inventory,
      iconFor,
      onChange: options.onChange,
    });
    stash.append(this.grid.element);

    this.crafting = new CraftingView({
      inventory: options.inventory,
      iconFor,
      onCraft: (recipeId) => {
        const crafted = options.onCraft(recipeId);
        if (crafted) this.refresh();
        return crafted;
      },
    });
    craftingColumn.append(this.crafting.element);

    element.querySelector<HTMLButtonElement>('[data-close]')?.addEventListener('click', options.onClose);
    element.addEventListener('click', (event) => {
      if (event.target === element) options.onClose();
    });
  }

  refresh(): void {
    this.grid.refresh();
    this.crafting.refresh();
  }

  dispose(): void {
    this.crafting.dispose();
    this.element.remove();
  }
}
