/**
 * The 9-slot hotbar: a cube icon, the slot number 1-9, the stack count and a
 * bright outline on the selected slot.
 */

import type { BlockRegistry, ItemId, ItemStack } from '../contracts';
import type { BuiltAtlas } from '../art/atlas';
import { getItem, itemName } from '../game/items';
import { createIconFactory } from './item-icon';

export interface HotbarViewOptions {
  atlas: BuiltAtlas;
  registry: BlockRegistry;
  onSelect(slot: number): void;
}

const SLOTS = 9;

export class HotbarView {
  readonly element: HTMLDivElement;
  private readonly iconFor: (itemId: ItemId) => string;
  private readonly onSelect: (slot: number) => void;
  private items: readonly (ItemStack | null)[] = [];
  private selected = 0;

  constructor(options: HotbarViewOptions) {
    this.onSelect = options.onSelect;
    this.iconFor = createIconFactory(options.atlas, options.registry);
    const element = document.createElement('div');
    element.className = 'vf-hotbar';
    element.setAttribute('role', 'toolbar');
    element.setAttribute('aria-label', 'Hotbar');
    this.element = element;
    this.render();
  }

  setItems(items: readonly (ItemStack | null)[], selected: number): void {
    this.items = items.slice(0, SLOTS);
    this.selected = selected;
    this.render();
  }

  setSelected(selected: number): void {
    this.selected = selected;
    this.render();
  }

  dispose(): void {
    this.element.remove();
  }

  private render(): void {
    this.element.replaceChildren();
    for (let slot = 0; slot < SLOTS; slot += 1) {
      const stack = this.items[slot] ?? null;
      const item = stack ? getItem(stack.itemId) : undefined;
      const label = stack ? item?.displayName ?? itemName(stack.itemId) : 'Empty';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = slot === this.selected ? 'vf-slot is-selected' : 'vf-slot';
      button.dataset['slot'] = String(slot);
      button.title = label;
      button.setAttribute('aria-label', `${label} (slot ${slot + 1})`);
      button.setAttribute('aria-pressed', String(slot === this.selected));

      const key = document.createElement('span');
      key.className = 'vf-slot__key';
      key.textContent = String(slot + 1);
      button.append(key);

      if (stack) {
        const image = document.createElement('img');
        image.className = 'vf-slot__icon';
        image.src = this.iconFor(stack.itemId);
        image.alt = '';
        image.draggable = false;
        button.append(image);
      }

      if (stack && stack.count > 1) {
        const count = document.createElement('span');
        count.className = 'vf-slot__count';
        count.textContent = String(stack.count);
        button.append(count);
      }

      button.addEventListener('click', () => this.onSelect(slot));
      this.element.append(button);
    }
  }
}
