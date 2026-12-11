/**
 * The 2x2 or 3x3 crafting grid with its result slot. Click a cell to place one
 * item from the picked stack; click again to take it back. Click the result to
 * craft once, shift-click it to craft as many as fit.
 */

import type { ItemId, ItemStack } from '../contracts';
import type { CraftingGrid } from '../game/crafting-grid';
import type { InventoryModel } from '../game/items';
import { getItem, itemName } from '../game/items';

export interface CraftingPanelOptions {
  grid: CraftingGrid;
  inventory: InventoryModel;
  iconFor(itemId: ItemId): string;
  /** Take one item from the picked inventory stack. */
  takeOne(): ItemStack | null;
  /** Give a stack back to the inventory. */
  putBack(stack: ItemStack): void;
  onChange(): void;
  onMessage(text: string): void;
  onSound?(): void;
}

export class CraftingPanel {
  readonly element: HTMLDivElement;
  private readonly grid: CraftingGrid;
  private readonly inventory: InventoryModel;
  private readonly iconFor: (itemId: ItemId) => string;
  private readonly takeOne: () => ItemStack | null;
  private readonly putBack: (stack: ItemStack) => void;
  private readonly onChange: () => void;
  private readonly onMessage: (text: string) => void;
  private readonly gridElement: HTMLDivElement;
  private readonly resultButton: HTMLButtonElement;
  private readonly hint: HTMLParagraphElement;
  private readonly onSound: (() => void) | undefined;
  private lastOutput: ItemId | null = null;

  constructor(options: CraftingPanelOptions) {
    this.grid = options.grid;
    this.inventory = options.inventory;
    this.iconFor = options.iconFor;
    this.takeOne = options.takeOne;
    this.putBack = options.putBack;
    this.onChange = options.onChange;
    this.onMessage = options.onMessage;
    this.onSound = options.onSound;

    const element = document.createElement('div');
    element.className = 'vf-craft';
    element.innerHTML = `
      <div class="vf-craft__head"><span>Crafting</span><span data-size></span></div>
      <div class="vf-craft__row">
        <div class="vf-craft__grid" role="group" aria-label="Crafting grid"></div>
        <span class="vf-craft__arrow" aria-hidden="true">→</span>
        <button type="button" class="vf-craft__result" aria-label="Crafting result"></button>
      </div>
      <p class="vf-craft__hint"></p>
    `;
    const grid = element.querySelector<HTMLDivElement>('.vf-craft__grid');
    const result = element.querySelector<HTMLButtonElement>('.vf-craft__result');
    const hint = element.querySelector<HTMLParagraphElement>('.vf-craft__hint');
    if (!grid || !result || !hint) throw new Error('Crafting markup is incomplete.');
    this.element = element;
    this.gridElement = grid;
    this.resultButton = result;
    this.hint = hint;
    this.resultButton.addEventListener('click', (event) => this.craft(event.shiftKey));
    this.refresh();
  }

  refresh(): void {
    const size = this.grid.size;
    this.element.querySelector<HTMLElement>('[data-size]')!.textContent =
      size === 3 ? '3×3 · crafting table' : '2×2 · no table';
    this.gridElement.style.gridTemplateColumns = `repeat(${size}, 44px)`;
    this.gridElement.replaceChildren();
    for (let row = 0; row < size; row += 1) {
      for (let column = 0; column < size; column += 1) {
        const index = row * 3 + column;
        const stack = this.grid.slots[index] ?? null;
        this.gridElement.append(this.cell(index, stack));
      }
    }

    this.resultButton.replaceChildren();
    const result = this.grid.result();
    this.resultButton.classList.toggle('is-ready', Boolean(result));
    if (result) {
      const image = document.createElement('img');
      image.src = this.iconFor(result.output);
      image.alt = '';
      image.draggable = false;
      this.resultButton.append(image);
      if (result.count > 1) {
        const count = document.createElement('span');
        count.className = 'vf-craft__count';
        count.textContent = String(result.count);
        this.resultButton.append(count);
      }
      this.resultButton.title = `${getItem(result.output)?.displayName ?? itemName(result.output)} ×${result.count}`;
    } else {
      this.resultButton.title = 'No recipe';
    }
    const output = result?.output ?? null;
    if (output && output !== this.lastOutput) this.onSound?.();
    this.lastOutput = output;
    this.hint.textContent = result
      ? 'Click the result, or shift-click for as many as fit.'
      : size === 3
        ? 'Put ingredients in the grid to see a result.'
        : 'Small shapes only. Place a crafting table for 3×3 recipes.';
  }

  private cell(index: number, stack: ItemStack | null): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'vf-craft__cell';
    button.dataset['cell'] = String(index);
    if (stack) {
      const image = document.createElement('img');
      image.src = this.iconFor(stack.itemId);
      image.alt = '';
      image.draggable = false;
      button.append(image);
      if (stack.count > 1) {
        const count = document.createElement('span');
        count.className = 'vf-craft__count';
        count.textContent = String(stack.count);
        button.append(count);
      }
      button.title = `${itemName(stack.itemId)} ×${stack.count}`;
    } else {
      button.title = 'Empty cell';
    }
    button.addEventListener('click', () => this.clickCell(index));
    return button;
  }

  private clickCell(index: number): void {
    const stack = this.grid.slots[index] ?? null;
    if (stack) {
      const taken = this.grid.take(index);
      if (taken) this.putBack(taken);
      this.onChange();
      return;
    }
    const one = this.takeOne();
    if (!one) return;
    if (!this.grid.place(index, one.itemId)) {
      this.putBack(one);
      return;
    }
    this.onChange();
  }

  private craft(all: boolean): void {
    const before = this.grid.result();
    if (!before) return;
    const made = all ? this.grid.craftAll(this.inventory) : this.grid.craft(this.inventory) ? 1 : 0;
    if (made === 0) {
      this.onMessage('Inventory full');
      return;
    }
    const name = getItem(before.output)?.displayName ?? itemName(before.output);
    this.onMessage(made > 1 ? `Made ${made} × ${name}` : `Made ${name}`);
    this.onChange();
  }
}
