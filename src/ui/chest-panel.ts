/**
 * The chest panel: 27 chest slots on top, the hotbar below, in the same slot
 * style as the inventory. A click moves one item, a shift-click moves a whole
 * stack, and Esc closes the panel.
 */

import type { ItemId, ItemStack } from '../contracts';
import { HOTBAR_SIZE, itemName, type InventoryModel } from '../game/items';
import { CHEST_SLOTS } from '../game/chest-store';
import { icon } from './icons';

export interface ChestPanelOptions {
  inventory: InventoryModel;
  chest: Array<ItemStack | null>;
  iconFor(itemId: ItemId): string;
  onChange(): void;
  onClose(): void;
  onSound?(): void;
}

export class ChestPanel {
  readonly element: HTMLDivElement;
  private readonly inventory: InventoryModel;
  private readonly chest: Array<ItemStack | null>;
  private readonly iconFor: (itemId: ItemId) => string;
  private readonly onChange: () => void;
  private readonly onSound: (() => void) | undefined;
  private readonly chestGrid: HTMLDivElement;
  private readonly hotbar: HTMLDivElement;
  private readonly hint: HTMLParagraphElement;
  private readonly onKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    this.options.onClose();
  };
  private readonly options: ChestPanelOptions;

  constructor(options: ChestPanelOptions) {
    this.options = options;
    this.inventory = options.inventory;
    this.chest = options.chest;
    this.iconFor = options.iconFor;
    this.onChange = options.onChange;
    this.onSound = options.onSound;

    const element = document.createElement('div');
    element.className = 'vf-overlay vf-chest';
    element.innerHTML = `
      <div class="vf-panel vf-panel--inventory" role="dialog" aria-modal="true" aria-label="Chest">
        <div class="vf-panel__head">
          <div>
            <h2 class="vf-panel__title">Chest</h2>
            <p class="vf-setting__hint">Click moves one item. Shift-click moves the whole stack.</p>
          </div>
          <button class="vf-icon-button" type="button" data-close aria-label="Close chest">${icon('close')}</button>
        </div>
        <div class="vf-panel__body">
          <p class="vf-inv__label">Chest <span>${CHEST_SLOTS} slots</span></p>
          <div class="vf-inv__grid vf-inv__grid--stash" data-chest-grid role="listbox" aria-label="Chest slots"></div>
          <div class="vf-inv__split"><span>Hotbar</span><span>${HOTBAR_SIZE} slots</span></div>
          <div class="vf-inv__grid vf-inv__grid--hotbar" data-chest-hotbar role="listbox" aria-label="Hotbar slots"></div>
          <p class="vf-inv__hint" role="status"></p>
        </div>
        <div class="vf-panel__foot">Click a chest slot to take one, click a hotbar slot to leave one. Esc closes.</div>
      </div>
    `;
    const grid = element.querySelector<HTMLDivElement>('[data-chest-grid]');
    const bar = element.querySelector<HTMLDivElement>('[data-chest-hotbar]');
    const hint = element.querySelector<HTMLParagraphElement>('.vf-inv__hint');
    if (!grid || !bar || !hint) throw new Error('Chest markup is incomplete.');
    this.element = element;
    this.chestGrid = grid;
    this.hotbar = bar;
    this.hint = hint;
    element.querySelector<HTMLButtonElement>('[data-close]')?.addEventListener('click', () => options.onClose());
    element.addEventListener('click', (event) => {
      if (event.target === element) options.onClose();
    });
    window.addEventListener('keydown', this.onKey);
    this.refresh();
  }

  refresh(): void {
    this.chestGrid.replaceChildren();
    for (let slot = 0; slot < CHEST_SLOTS; slot += 1) this.chestGrid.append(this.cell('chest', slot));
    this.hotbar.replaceChildren();
    for (let slot = 0; slot < HOTBAR_SIZE; slot += 1) this.hotbar.append(this.cell('inv', slot));
    // The status line starts empty: the same sentence is already in the body
    // line above and in the foot, so repeating it here was noise.
    this.hint.textContent = '';
  }

  private cell(from: 'chest' | 'inv', slot: number): HTMLButtonElement {
    const stack = (from === 'chest' ? this.chest[slot] : this.inventory.slots[slot]) ?? null;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'vf-inv__cell';
    button.dataset['chestSlot'] = String(slot);
    button.setAttribute('role', 'option');
    button.title = stack ? `${itemName(stack.itemId)} x${stack.count}` : `Empty slot ${slot + 1}`;
    button.setAttribute('aria-label', button.title);
    if (stack) {
      const image = document.createElement('img');
      image.src = this.iconFor(stack.itemId);
      image.alt = '';
      image.draggable = false;
      button.append(image);
      if (stack.count > 1) {
        const count = document.createElement('span');
        count.className = 'vf-inv__count';
        count.textContent = String(stack.count);
        button.append(count);
      }
    }
    button.addEventListener('click', (event) => {
      if (from === 'chest') this.take(slot, event.shiftKey);
      else this.leave(slot, event.shiftKey);
    });
    return button;
  }

  /** Chest → hotbar: one item, or the whole stack on a shift-click. */
  private take(slot: number, stack: boolean): void {
    const source = this.chest[slot];
    if (!source) return;
    const count = stack ? source.count : 1;
    const left = this.inventory.add(source.itemId, count);
    const moved = count - left;
    if (moved <= 0) {
      this.hint.textContent = 'No room for that.';
      return;
    }
    source.count -= moved;
    if (source.count <= 0) this.chest[slot] = null;
    this.settle();
  }

  /** Hotbar → chest: one item, or the whole stack on a shift-click. */
  private leave(slot: number, stack: boolean): void {
    const source = this.inventory.slots[slot];
    if (!source) return;
    const count = stack ? source.count : 1;
    let left = count;
    for (let index = 0; index < CHEST_SLOTS && left > 0; index += 1) {
      const target = this.chest[index];
      if (target && target.itemId === source.itemId) {
        const room = Math.max(0, 9999 - target.count);
        const put = Math.min(room, left);
        target.count += put;
        left -= put;
      }
    }
    for (let index = 0; index < CHEST_SLOTS && left > 0; index += 1) {
      if (this.chest[index]) continue;
      this.chest[index] = { itemId: source.itemId, count: Math.min(9999, left) };
      left -= Math.min(9999, left);
    }
    if (left === count) {
      this.hint.textContent = 'The chest is full.';
      return;
    }
    this.inventory.remove(source.itemId, count - left);
    this.settle();
  }

  private settle(): void {
    this.onSound?.();
    this.refresh();
    this.onChange();
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKey);
    this.element.remove();
  }
}
