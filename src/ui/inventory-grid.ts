/**
 * The inventory grid: 27 backpack slots, then the 9 hotbar slots below.
 * Click to pick a stack, click a slot to place it, shift-click to send a
 * stack to the other row, or drag a stack onto another slot.
 */

import type { ItemId, ItemStack } from '../contracts';
import {
  HOTBAR_SIZE,
  InventoryModel,
  itemName,
  toolForItem,
  type ItemDefinition,
} from '../game/items';
import { getItem } from '../game/items';
import { moveStack, quickMove } from '../game/inventory-actions';

export interface InventoryGridOptions {
  inventory: InventoryModel;
  iconFor(itemId: ItemId): string;
  onSound?(): void;
  onChange(): void;
}

export class InventoryGrid {
  readonly element: HTMLDivElement;
  private readonly inventory: InventoryModel;
  private readonly iconFor: (itemId: ItemId) => string;
  private readonly onChange: () => void;
  private readonly onSound: (() => void) | undefined;
  private readonly stash: HTMLDivElement;
  private readonly hotbar: HTMLDivElement;
  private readonly hint: HTMLParagraphElement;
  private picked: number | null = null;

  constructor(options: InventoryGridOptions) {
    this.inventory = options.inventory;
    this.iconFor = options.iconFor;
    this.onChange = options.onChange;
    this.onSound = options.onSound;

    const element = document.createElement('div');
    element.className = 'vf-inv';
    element.innerHTML = `
      <p class="vf-inv__label">Backpack <span>27 slots</span></p>
      <div class="vf-inv__grid vf-inv__grid--stash" role="listbox" aria-label="Backpack slots"></div>
      <div class="vf-inv__split"><span>Hotbar</span><span>9 slots</span></div>
      <div class="vf-inv__grid vf-inv__grid--hotbar" role="listbox" aria-label="Hotbar slots"></div>
      <p class="vf-inv__hint" role="status"></p>
    `;
    const stash = element.querySelector<HTMLDivElement>('.vf-inv__grid--stash');
    const hotbar = element.querySelector<HTMLDivElement>('.vf-inv__grid--hotbar');
    const hint = element.querySelector<HTMLParagraphElement>('.vf-inv__hint');
    if (!stash || !hotbar || !hint) throw new Error('Inventory grid markup is incomplete.');
    this.element = element;
    this.stash = stash;
    this.hotbar = hotbar;
    this.hint = hint;
    this.refresh();
  }

  refresh(): void {
    this.stash.replaceChildren();
    for (let slot = HOTBAR_SIZE; slot < this.inventory.slots.length; slot += 1) {
      this.stash.append(this.cell(slot));
    }
    this.hotbar.replaceChildren();
    for (let slot = 0; slot < HOTBAR_SIZE; slot += 1) {
      this.hotbar.append(this.cell(slot));
    }
    const stack = this.picked === null ? null : this.inventory.slots[this.picked] ?? null;
    this.hint.textContent = stack
      ? `Holding ${itemName(stack.itemId)} ×${stack.count} — click a slot to place it. Right-click to cancel.`
      : 'Click a stack to pick it up. Shift-click sends it to the other row. Drag also works.';
  }

  private cell(slot: number): HTMLButtonElement {
    const stack = this.inventory.slots[slot] ?? null;
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset['slot'] = String(slot);
    button.setAttribute('role', 'option');
    button.setAttribute('aria-selected', String(slot === this.inventory.selected && slot < HOTBAR_SIZE));
    const classes = ['vf-inv__cell'];
    if (slot === this.picked) classes.push('is-picked');
    if (slot < HOTBAR_SIZE && slot === this.inventory.selected) classes.push('is-selected');
    button.className = classes.join(' ');
    button.title = stack ? stackLabel(stack) : `Empty slot ${slot + 1}`;
    button.setAttribute('aria-label', button.title);

    if (stack) {
      button.draggable = true;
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
      const tool = toolForItem(stack.itemId);
      if (tool && stack.durability !== undefined) {
        const bar = document.createElement('span');
        bar.className = 'vf-inv__durability';
        const fill = document.createElement('span');
        const ratio = Math.max(0, Math.min(1, stack.durability / tool.durability));
        fill.style.width = `${Math.round(ratio * 100)}%`;
        bar.append(fill);
        button.append(bar);
      }
    }

    if (slot < HOTBAR_SIZE) {
      const key = document.createElement('span');
      key.className = 'vf-inv__key';
      key.textContent = String(slot + 1);
      button.append(key);
    }

    button.addEventListener('click', (event) => this.click(slot, event.shiftKey));
    button.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      if (this.picked === null) return;
      this.picked = null;
      this.refresh();
    });
    button.addEventListener('dragstart', (event) => {
      if (!stack || !event.dataTransfer) {
        event.preventDefault();
        return;
      }
      event.dataTransfer.setData('text/plain', String(slot));
      event.dataTransfer.effectAllowed = 'move';
    });
    button.addEventListener('dragover', (event) => {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    });
    button.addEventListener('drop', (event) => {
      event.preventDefault();
      if (!event.dataTransfer) return;
      const from = Number.parseInt(event.dataTransfer.getData('text/plain'), 10);
      this.place(from, slot);
    });
    return button;
  }

  /** The crafting panel takes one item at a time from the picked stack. */
  takeOnePicked(): ItemStack | null {
    if (this.picked === null) return null;
    const stack = this.inventory.slots[this.picked];
    if (!stack) {
      this.picked = null;
      this.refresh();
      return null;
    }
    const itemId = stack.itemId;
    stack.count -= 1;
    if (stack.count <= 0) this.picked = null;
    this.refresh();
    return { itemId, count: 1 };
  }

  /** Give items back to the inventory, e.g. from a crafting cell. */
  putBack(stack: ItemStack): void {
    this.inventory.add(stack.itemId, stack.count);
    this.refresh();
  }

  private click(slot: number, shift: boolean): void {
    if (shift) {
      if (quickMove(this.inventory, slot)) {
        this.picked = null;
        this.refresh();
        this.onChange();
      }
      return;
    }
    if (this.picked === null) {
      if (!this.inventory.slots[slot]) return;
      this.picked = slot;
      this.onSound?.();
      this.refresh();
      return;
    }
    this.place(this.picked, slot);
  }

  private place(from: number, to: number): void {
    this.picked = null;
    if (Number.isFinite(from) && moveStack(this.inventory, from, to)) {
      this.onSound?.();
      this.refresh();
      this.onChange();
      return;
    }
    this.refresh();
  }
}

function stackLabel(stack: ItemStack): string {
  const item: ItemDefinition | undefined = getItem(stack.itemId);
  const name = item?.displayName ?? itemName(stack.itemId);
  return stack.count > 1 ? `${name} ×${stack.count}` : name;
}
