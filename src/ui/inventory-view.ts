/**
 * Inventory screen: the 27 + 9 slot grid on the left, and the crafting grid
 * with the recipe list on the right. The grid module owns every inventory move
 * and the crafting module owns the grid, so this file only lays them out.
 */

import type { BlockRegistry, ItemId } from '../contracts';
import type { BuiltAtlas } from '../art/atlas';
import { CraftingGrid, type GridSize } from '../game/crafting-grid';
import { makeStack, type InventoryModel } from '../game/items';
import { createIconFactory } from './item-icon';
import { icon } from './icons';
import { CraftingPanel } from './crafting-panel';
import { InventoryGrid } from './inventory-grid';
import { RecipeList } from './recipe-list';

export interface InventoryViewOptions {
  atlas: BuiltAtlas;
  registry: BlockRegistry;
  inventory: InventoryModel;
  size: GridSize;
  onChange(): void;
  onMessage(text: string): void;
  onSound?(kind: 'click' | 'chime'): void;
  onClose(): void;
}

export class InventoryView {
  readonly element: HTMLDivElement;
  private readonly inventory: InventoryModel;
  private readonly grid = new CraftingGrid();
  private readonly stash: InventoryGrid;
  private readonly crafting: CraftingPanel;
  private readonly list: RecipeList;

  constructor(options: InventoryViewOptions) {
    this.inventory = options.inventory;
    const iconFor: (itemId: ItemId) => string = createIconFactory(options.atlas, options.registry);
    this.grid.setSize(options.size);

    const element = document.createElement('div');
    element.className = 'vf-overlay vf-inventory';
    element.innerHTML = `
      <div class="vf-panel vf-panel--inventory" role="dialog" aria-modal="true" aria-labelledby="vf-inventory-title">
        <div class="vf-panel__head">
          <div>
            <h2 class="vf-panel__title" id="vf-inventory-title">Inventory</h2>
            <p class="vf-setting__hint">Pick a stack, then click a crafting cell to place one item.</p>
          </div>
          <button class="vf-icon-button" type="button" data-close aria-label="Close inventory">${icon('close')}</button>
        </div>
        <div class="vf-panel__body">
          <div class="vf-inventory__columns">
            <div class="vf-inventory__stash"></div>
            <div class="vf-inventory__craft"></div>
          </div>
        </div>
        <div class="vf-panel__foot">Click to pick up, click again to place. Shift-click moves a whole stack. E or Esc closes.</div>
      </div>
    `;
    this.element = element;

    const stashHost = element.querySelector<HTMLDivElement>('.vf-inventory__stash');
    const craftHost = element.querySelector<HTMLDivElement>('.vf-inventory__craft');
    if (!stashHost || !craftHost) throw new Error('Inventory markup is incomplete.');

    const changed = (): void => {
      this.stash.refresh();
      this.crafting.refresh();
      this.list.refresh(this.grid.size);
      options.onChange();
    };

    this.stash = new InventoryGrid({
      inventory: options.inventory,
      iconFor,
      onSound: () => options.onSound?.('click'),
      onChange: options.onChange,
    });
    stashHost.append(this.stash.element);

    this.crafting = new CraftingPanel({
      grid: this.grid,
      inventory: this.inventory,
      iconFor,
      takeOne: () => this.stash.takeOnePicked(),
      putBack: (stack) => this.stash.putBack(stack),
      onChange: changed,
      onMessage: options.onMessage,
      onSound: () => options.onSound?.('chime'),
    });
    craftHost.append(this.crafting.element);

    this.list = new RecipeList({ inventory: this.inventory, iconFor });
    this.list.refresh(this.grid.size);
    craftHost.append(this.list.element);

    element.querySelector<HTMLButtonElement>('[data-close]')?.addEventListener('click', options.onClose);
    element.addEventListener('click', (event) => {
      if (event.target === element) options.onClose();
    });
  }

  /** Fill the crafting grid for a capture or a test. */
  setCrafting(items: Array<{ itemId: ItemId; count: number } | null>): void {
    this.grid.clear();
    items.slice(0, 9).forEach((entry, index) => {
      if (entry) this.grid.slots[index] = makeStack(entry.itemId, entry.count);
    });
    this.crafting.refresh();
    this.list.refresh(this.grid.size);
  }

  /** Give the crafting cells back to the inventory before closing. */
  returnCrafting(): void {
    this.grid.returnAll(this.inventory);
    this.stash.refresh();
  }

  refresh(): void {
    this.stash.refresh();
    this.crafting.refresh();
    this.list.refresh(this.grid.size);
  }

  dispose(): void {
    this.element.remove();
  }
}
