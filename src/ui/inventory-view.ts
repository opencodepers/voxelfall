/**
 * Phase 4 inventory: 36 slots (first row is the hotbar), item counts,
 * durability bars and a recipe book. Colours come from the palette and the
 * layout uses the existing --vf-* tokens.
 */

import type { BlockRegistry, ItemId, ItemStack } from '../contracts';
import type { BuiltAtlas } from '../art/atlas';
import { PALETTE } from '../art/palette';
import {
  HOTBAR_SIZE,
  InventoryModel,
  blockForItem,
  getItem,
  itemName,
  toolForItem,
} from '../game/items';
import { CraftingView } from './crafting-view';
import { icon } from './icons';

export interface InventoryViewOptions {
  atlas: BuiltAtlas;
  registry: BlockRegistry;
  inventory: InventoryModel;
  onSelectSlot(slot: number): void;
  onCraft(recipeId: string): boolean;
  onClose(): void;
}

const ICON_SIZE = 32;

function drawTool(
  context: CanvasRenderingContext2D,
  kind: string,
  head: string,
): void {
  const handle = PALETTE.bark;
  context.fillStyle = handle;
  for (let step = 0; step < 9; step += 1) {
    context.fillRect(8 + step * 2, 24 - step * 2, 3, 3);
  }
  context.fillStyle = head;
  if (kind === 'pick') {
    context.fillRect(7, 5, 20, 3);
    context.fillRect(7, 8, 3, 4);
    context.fillRect(24, 8, 3, 4);
  } else if (kind === 'axe') {
    context.fillRect(17, 4, 10, 8);
    context.fillRect(15, 6, 3, 4);
  } else if (kind === 'shovel') {
    context.fillRect(18, 3, 8, 8);
    context.fillRect(20, 11, 4, 3);
  } else if (kind === 'blade') {
    context.fillRect(18, 2, 4, 16);
    context.fillRect(16, 16, 8, 3);
  } else {
    context.fillRect(16, 4, 8, 8);
  }
}

function drawResource(context: CanvasRenderingContext2D, itemId: ItemId): void {
  const set = (key: keyof typeof PALETTE): string => PALETTE[key];
  if (itemId === 'stick') {
    context.fillStyle = set('bark');
    for (let step = 0; step < 9; step += 1) context.fillRect(8 + step * 2, 24 - step * 2, 3, 3);
    return;
  }
  if (itemId === 'coal') {
    context.fillStyle = set('void');
    context.fillRect(9, 10, 14, 12);
    context.fillStyle = set('shadow');
    context.fillRect(12, 8, 8, 4);
    return;
  }
  if (itemId === 'iron') {
    context.fillStyle = set('mist');
    context.fillRect(8, 12, 16, 8);
    context.fillStyle = set('steel');
    context.fillRect(10, 20, 12, 3);
    return;
  }
  if (itemId === 'ember') {
    context.fillStyle = set('ember');
    context.beginPath();
    context.moveTo(16, 5);
    context.lineTo(25, 16);
    context.lineTo(16, 27);
    context.lineTo(7, 16);
    context.closePath();
    context.fill();
    context.fillStyle = set('emberLight');
    context.fillRect(14, 12, 4, 4);
    return;
  }
  if (itemId === 'stone_brick') {
    context.fillStyle = set('stone');
    context.fillRect(5, 7, 22, 18);
    context.fillStyle = set('stoneDeep');
    for (let y = 7; y < 25; y += 6) context.fillRect(5, y, 22, 2);
    for (let y = 7; y < 25; y += 6) {
      for (let x = 5 + ((y / 6) % 2) * 6; x < 27; x += 12) context.fillRect(x, y, 2, 6);
    }
    return;
  }
  if (itemId === 'fence') {
    context.fillStyle = set('bark');
    context.fillRect(7, 6, 3, 20);
    context.fillRect(22, 6, 3, 20);
    context.fillRect(7, 10, 18, 3);
    context.fillRect(7, 19, 18, 3);
    return;
  }
  context.fillStyle = set('steel');
  context.fillRect(7, 7, 18, 18);
  context.fillStyle = set('chalk');
  context.font = 'bold 12px sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(itemId.slice(0, 1).toUpperCase(), 16, 16);
}

function createIconFactory(atlas: BuiltAtlas, registry: BlockRegistry): (itemId: ItemId) => string {
  const cache = new Map<ItemId, string>();
  return (itemId: ItemId): string => {
    const cached = cache.get(itemId);
    if (cached) return cached;

    const item = getItem(itemId);
    const blockId = blockForItem(itemId);
    if (blockId !== undefined) {
      const definition = registry.get(blockId);
      if (definition) {
        const url = atlas.previewUrl(definition.textures.south, 2);
        cache.set(itemId, url);
        return url;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = ICON_SIZE;
    canvas.height = ICON_SIZE;
    const context = canvas.getContext('2d');
    if (!context) return '';
    context.imageSmoothingEnabled = false;
    const tool = item?.tool;
    if (tool) {
      const head =
        itemId.startsWith('stone_')
          ? PALETTE.stoneLight
          : itemId.startsWith('iron_')
            ? PALETTE.mist
            : PALETTE.bark;
      drawTool(context, tool.kind, head);
    } else {
      drawResource(context, itemId);
    }
    const url = canvas.toDataURL('image/png');
    cache.set(itemId, url);
    return url;
  };
}

export class InventoryView {
  readonly element: HTMLDivElement;
  private readonly inventory: InventoryModel;
  private readonly iconFor: (itemId: ItemId) => string;
  private readonly grid: HTMLDivElement;
  private readonly crafting: CraftingView;

  constructor(options: InventoryViewOptions) {
    this.inventory = options.inventory;
    this.iconFor = createIconFactory(options.atlas, options.registry);

    const element = document.createElement('div');
    element.className = 'vf-overlay vf-inventory';
    element.innerHTML = `
      <div class="vf-panel vf-panel--wide" role="dialog" aria-modal="true" aria-labelledby="vf-inventory-title">
        <div class="vf-panel__head">
          <div>
            <h2 class="vf-panel__title" id="vf-inventory-title">Inventory</h2>
            <p class="vf-setting__hint">First row is your hotbar. Click a backpack slot to swap it with the selected slot.</p>
          </div>
          <button class="vf-icon-button" type="button" data-close aria-label="Close inventory">${icon('close')}</button>
        </div>
        <div class="vf-panel__body">
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:var(--vf-space-5);align-items:start">
            <div>
              <div class="vf-setting__label" style="margin-bottom:var(--vf-space-2)">Backpack</div>
              <div class="vf-inventory__grid" role="listbox" aria-label="Inventory slots" style="grid-template-columns:repeat(9,minmax(0,1fr));max-height:46vh"></div>
            </div>
            <div class="vf-crafting__column"></div>
          </div>
        </div>
        <div class="vf-panel__foot">E or Esc closes. Tools lose durability as you mine; craft replacements from the recipe book.</div>
      </div>
    `;

    const grid = element.querySelector<HTMLDivElement>('.vf-inventory__grid');
    const craftingColumn = element.querySelector<HTMLDivElement>('.vf-crafting__column');
    if (!grid || !craftingColumn) throw new Error('Inventory markup is incomplete.');
    this.grid = grid;
    this.element = element;

    this.crafting = new CraftingView({
      inventory: this.inventory,
      iconFor: this.iconFor,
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

    this.refresh();
    this.grid.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-slot]');
      if (!target) return;
      const slot = Number.parseInt(target.dataset['slot'] ?? '', 10);
      if (!Number.isFinite(slot)) return;
      options.onSelectSlot(slot);
      this.refresh();
    });
  }

  refresh(): void {
    this.grid.replaceChildren();
    for (let slot = 0; slot < this.inventory.slots.length; slot += 1) {
      this.grid.append(this.renderSlot(slot, this.inventory.slots[slot] ?? null));
    }
    this.crafting.refresh();
  }

  private renderSlot(slot: number, stack: ItemStack | null): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'vf-item';
    button.dataset['slot'] = String(slot);
    button.setAttribute('role', 'option');
    button.setAttribute('aria-selected', String(slot === this.inventory.selected));
    button.style.cssText = [
      'position:relative',
      'min-height:48px',
      'padding:4px',
      'gap:2px',
      slot === this.inventory.selected ? 'border-color:var(--vf-color-accent)' : '',
      slot < HOTBAR_SIZE ? 'background:color-mix(in srgb, var(--vf-color-slate) 65%, transparent)' : '',
    ].join(';');
    if (slot === this.inventory.selected) button.classList.add('is-selected');

    if (stack) {
      const item = getItem(stack.itemId);
      const image = document.createElement('img');
      image.className = 'vf-item__icon';
      image.src = this.iconFor(stack.itemId);
      image.alt = '';
      image.draggable = false;
      image.style.cssText = 'width:28px;height:28px';
      button.append(image);
      button.title = `${item?.displayName ?? itemName(stack.itemId)}${stack.count > 1 ? ` ×${stack.count}` : ''}`;
      button.setAttribute('aria-label', button.title);

      if (stack.count > 1) {
        const count = document.createElement('span');
        count.textContent = String(stack.count);
        count.style.cssText =
          'position:absolute;right:3px;bottom:1px;font-size:10px;font-weight:700;color:var(--vf-color-paper);text-shadow:0 1px 0 var(--vf-color-void)';
        button.append(count);
      }

      const tool = toolForItem(stack.itemId);
      if (tool && stack.durability !== undefined) {
        const bar = document.createElement('span');
        const ratio = Math.max(0, Math.min(1, stack.durability / tool.durability));
        bar.style.cssText = [
          'position:absolute',
          'left:4px',
          'right:4px',
          'bottom:2px',
          'height:2px',
          'background:var(--vf-color-shadow)',
        ].join(';');
        const fill = document.createElement('span');
        fill.style.cssText = [
          'display:block',
          'height:100%',
          `width:${Math.round(ratio * 100)}%`,
          `background:${ratio > 0.35 ? 'var(--vf-color-accent)' : 'var(--vf-color-sunset-pink)'}`,
        ].join(';');
        bar.append(fill);
        button.append(bar);
      }
    } else {
      button.setAttribute('aria-label', `Empty slot ${slot + 1}`);
    }

    if (slot < HOTBAR_SIZE) {
      const key = document.createElement('span');
      key.className = 'vf-slot__key';
      key.textContent = String(slot + 1);
      button.append(key);
    }
    return button;
  }

  dispose(): void {
    this.crafting.dispose();
    this.element.remove();
  }
}

export { createIconFactory };
