/**
 * Phase 4 item catalogue and inventory model.
 *
 * Blocks are items with stable `block:<name>` keys. Tools are separate items
 * with a tier and durability. The model is plain data so it can be saved and
 * restored without Three.js or DOM dependencies.
 */

import type {
  BlockDefinition,
  BlockId,
  InventoryState,
  ItemId,
  ItemStack,
  ToolKind,
} from '../contracts';
import { BlockIds, DEFAULT_BLOCKS } from '../world/blocks';

export const INVENTORY_SIZE = 36;
export const HOTBAR_SIZE = 9;

export interface ToolDefinition {
  readonly kind: ToolKind;
  readonly tier: number;
  readonly durability: number;
}

export interface ItemDefinition {
  readonly id: ItemId;
  readonly displayName: string;
  readonly maxStack: number;
  /** Placeable block item, when this item can be placed. */
  readonly blockId?: BlockId;
  readonly tool?: ToolDefinition;
  /** Short line for the recipe book. */
  readonly hint?: string;
}

const blockItems: ItemDefinition[] = DEFAULT_BLOCKS.filter(
  (definition) => !definition.liquid && definition.hardness >= 0,
).map((definition) => ({
  id: `block:${definition.name}`,
  displayName: definition.displayName,
  maxStack: 64,
  blockId: definition.id,
  hint: 'Placeable block',
}));

const resourceItems: ItemDefinition[] = [
  { id: 'stick', displayName: 'Stick', maxStack: 64, hint: 'Crafting material' },
  { id: 'coal', displayName: 'Coal', maxStack: 64, hint: 'Fuel and torches' },
  { id: 'iron', displayName: 'Iron ingot', maxStack: 64, hint: 'Tool heads' },
  { id: 'ember', displayName: 'Ember', maxStack: 64, hint: 'Warm light and glass' },
  { id: 'stone_brick', displayName: 'Stone bricks', maxStack: 64, hint: 'Building material' },
  { id: 'fence', displayName: 'Fence', maxStack: 64, hint: 'Garden edging' },
];

const toolItems: ItemDefinition[] = [
  {
    id: 'wood_pick',
    displayName: 'Wood pick',
    maxStack: 1,
    tool: { kind: 'pick', tier: 1, durability: 60 },
    hint: 'Tier 1 mining',
  },
  {
    id: 'stone_pick',
    displayName: 'Stone pick',
    maxStack: 1,
    tool: { kind: 'pick', tier: 2, durability: 140 },
    hint: 'Tier 2 mining',
  },
  {
    id: 'wood_axe',
    displayName: 'Wood axe',
    maxStack: 1,
    tool: { kind: 'axe', tier: 1, durability: 60 },
    hint: 'Tier 1 chopping',
  },
  {
    id: 'stone_axe',
    displayName: 'Stone axe',
    maxStack: 1,
    tool: { kind: 'axe', tier: 2, durability: 140 },
    hint: 'Tier 2 chopping',
  },
  {
    id: 'wood_shovel',
    displayName: 'Wood shovel',
    maxStack: 1,
    tool: { kind: 'shovel', tier: 1, durability: 60 },
    hint: 'Tier 1 digging',
  },
  {
    id: 'stone_shovel',
    displayName: 'Stone shovel',
    maxStack: 1,
    tool: { kind: 'shovel', tier: 2, durability: 140 },
    hint: 'Tier 2 digging',
  },
  {
    id: 'iron_blade',
    displayName: 'Iron blade',
    maxStack: 1,
    tool: { kind: 'blade', tier: 2, durability: 180 },
    hint: 'Fights the night shade',
  },
];

export const ITEMS: readonly ItemDefinition[] = [...blockItems, ...resourceItems, ...toolItems];

const ITEM_BY_ID = new Map<ItemId, ItemDefinition>(ITEMS.map((item) => [item.id, item]));
const ITEM_BY_BLOCK = new Map<BlockId, ItemDefinition>(
  blockItems
    .filter((item) => item.blockId !== undefined)
    .map((item) => [item.blockId as BlockId, item]),
);

export function getItem(itemId: ItemId): ItemDefinition | undefined {
  return ITEM_BY_ID.get(itemId);
}

export function requireItem(itemId: ItemId): ItemDefinition {
  const item = ITEM_BY_ID.get(itemId);
  if (!item) throw new Error(`Unknown item: ${itemId}`);
  return item;
}

export function itemForBlock(blockId: BlockId): ItemId | undefined {
  return ITEM_BY_BLOCK.get(blockId)?.id;
}

export function blockForItem(itemId: ItemId): BlockId | undefined {
  return ITEM_BY_ID.get(itemId)?.blockId;
}

export function toolForItem(itemId: ItemId): ToolDefinition | undefined {
  return ITEM_BY_ID.get(itemId)?.tool;
}

export function itemName(itemId: ItemId): string {
  return ITEM_BY_ID.get(itemId)?.displayName ?? itemId;
}

export function itemMaxStack(itemId: ItemId): number {
  return ITEM_BY_ID.get(itemId)?.maxStack ?? 64;
}

export function itemForBlockDefinition(definition: BlockDefinition): ItemId {
  return `block:${definition.name}`;
}

/** A stack with the tool's full durability when the caller did not set one. */
export function makeStack(itemId: ItemId, count = 1, durability?: number): ItemStack {
  const item = requireItem(itemId);
  const stack: ItemStack = { itemId, count: Math.max(1, Math.min(item.maxStack, Math.floor(count))) };
  if (item.tool) stack.durability = durability ?? item.tool.durability;
  return stack;
}

export interface RecipeIngredient {
  /** Any one of these item ids satisfies the ingredient. */
  readonly itemIds: readonly ItemId[];
  readonly count: number;
}

export interface Recipe {
  readonly id: string;
  readonly name: string;
  readonly output: ItemStack;
  readonly ingredients: readonly RecipeIngredient[];
  readonly hint: string;
}

function ingredient(itemIds: readonly ItemId[], count: number): RecipeIngredient {
  return { itemIds, count };
}

function output(itemId: ItemId, count: number): ItemStack {
  return makeStack(itemId, count);
}

export const RECIPES: readonly Recipe[] = [
  {
    id: 'planks',
    name: 'Planks',
    output: output('block:planks', 4),
    ingredients: [ingredient(['block:timber', 'block:cherrylog'], 1)],
    hint: 'Any log becomes four planks.',
  },
  {
    id: 'sticks',
    name: 'Sticks',
    output: output('stick', 4),
    ingredients: [ingredient(['block:planks'], 2)],
    hint: 'Two planks make four sticks.',
  },
  {
    id: 'wood_pick',
    name: 'Wood pick',
    output: output('wood_pick', 1),
    ingredients: [ingredient(['block:planks'], 3), ingredient(['stick'], 2)],
    hint: 'Tier 1 pick for stone.',
  },
  {
    id: 'wood_axe',
    name: 'Wood axe',
    output: output('wood_axe', 1),
    ingredients: [ingredient(['block:planks'], 3), ingredient(['stick'], 2)],
    hint: 'Tier 1 axe for timber.',
  },
  {
    id: 'wood_shovel',
    name: 'Wood shovel',
    output: output('wood_shovel', 1),
    ingredients: [ingredient(['block:planks'], 1), ingredient(['stick'], 2)],
    hint: 'Tier 1 shovel for soil.',
  },
  {
    id: 'stone_pick',
    name: 'Stone pick',
    output: output('stone_pick', 1),
    ingredients: [ingredient(['block:stone'], 3), ingredient(['stick'], 2)],
    hint: 'Tier 2 pick, faster and stronger.',
  },
  {
    id: 'stone_axe',
    name: 'Stone axe',
    output: output('stone_axe', 1),
    ingredients: [ingredient(['block:stone'], 3), ingredient(['stick'], 2)],
    hint: 'Tier 2 axe.',
  },
  {
    id: 'stone_shovel',
    name: 'Stone shovel',
    output: output('stone_shovel', 1),
    ingredients: [ingredient(['block:stone'], 1), ingredient(['stick'], 2)],
    hint: 'Tier 2 shovel.',
  },
  {
    id: 'torches',
    name: 'Torches',
    output: output('block:torch', 4),
    ingredients: [ingredient(['stick'], 1), ingredient(['coal'], 1)],
    hint: 'Four warm lights.',
  },
  {
    id: 'glass',
    name: 'Glass',
    output: output('block:glass', 2),
    ingredients: [ingredient(['block:dune'], 2), ingredient(['ember'], 1)],
    hint: 'Sand and ember make glass.',
  },
  {
    id: 'stone_bricks',
    name: 'Stone bricks',
    output: output('stone_brick', 4),
    ingredients: [ingredient(['block:stone'], 4)],
    hint: 'Cut stone for walls and paths.',
  },
  {
    id: 'fence',
    name: 'Fence',
    output: output('fence', 4),
    ingredients: [ingredient(['stick'], 4), ingredient(['block:planks'], 2)],
    hint: 'Garden edging and terraces.',
  },
  {
    id: 'iron_blade',
    name: 'Iron blade',
    output: output('iron_blade', 1),
    ingredients: [ingredient(['iron'], 2), ingredient(['stick'], 1)],
    hint: 'A blade for the night shade.',
  },
  {
    id: 'ember_lantern',
    name: 'Ember lantern',
    output: output('block:glowshard', 1),
    ingredients: [ingredient(['ember'], 2), ingredient(['block:glass'], 1)],
    hint: 'A steady glow for courtyards.',
  },
];

export function recipeById(id: string): Recipe | undefined {
  return RECIPES.find((recipe) => recipe.id === id);
}

export class InventoryModel {
  readonly slots: Array<ItemStack | null>;
  selected = 0;

  constructor(state?: InventoryState) {
    this.slots = new Array<ItemStack | null>(INVENTORY_SIZE).fill(null);
    if (state) {
      state.slots.slice(0, INVENTORY_SIZE).forEach((stack, index) => {
        this.slots[index] = stack ? { ...stack } : null;
      });
      this.selected = Math.max(0, Math.min(HOTBAR_SIZE - 1, state.selected));
    }
  }

  get selectedStack(): ItemStack | null {
    return this.slots[this.selected] ?? null;
  }

  setSelected(index: number): void {
    if (index >= 0 && index < HOTBAR_SIZE) this.selected = index;
  }

  count(itemId: ItemId): number {
    let total = 0;
    for (const stack of this.slots) {
      if (stack?.itemId === itemId) total += stack.count;
    }
    return total;
  }

  /** Adds items and returns the count that did not fit. */
  add(itemId: ItemId, count = 1, durability?: number): number {
    const item = requireItem(itemId);
    let remaining = Math.max(0, Math.floor(count));
    if (remaining === 0) return 0;

    if (item.maxStack > 1) {
      for (const stack of this.slots) {
        if (remaining <= 0) break;
        if (stack?.itemId !== itemId) continue;
        const room = item.maxStack - stack.count;
        if (room <= 0) continue;
        const moved = Math.min(room, remaining);
        stack.count += moved;
        remaining -= moved;
      }
    }

    while (remaining > 0) {
      const empty = this.slots.findIndex((stack) => stack === null);
      if (empty < 0) break;
      const moved = Math.min(item.maxStack, remaining);
      this.slots[empty] = makeStack(itemId, moved, durability);
      remaining -= moved;
    }
    return remaining;
  }

  /** Removes items and returns how many were removed. */
  remove(itemId: ItemId, count = 1): number {
    let remaining = Math.max(0, Math.floor(count));
    let removed = 0;
    for (let index = 0; index < this.slots.length && remaining > 0; index += 1) {
      const stack = this.slots[index];
      if (stack?.itemId !== itemId) continue;
      const taken = Math.min(stack.count, remaining);
      stack.count -= taken;
      remaining -= taken;
      removed += taken;
      if (stack.count <= 0) this.slots[index] = null;
    }
    return removed;
  }

  canAdd(itemId: ItemId, count = 1): boolean {
    const item = requireItem(itemId);
    let room = 0;
    for (const stack of this.slots) {
      if (stack === null) room += item.maxStack;
      else if (stack.itemId === itemId) room += Math.max(0, item.maxStack - stack.count);
      if (room >= count) return true;
    }
    return room >= count;
  }

  canCraft(recipe: Recipe): boolean {
    return recipe.ingredients.every((entry) => {
      const available = entry.itemIds.reduce((sum, itemId) => sum + this.count(itemId), 0);
      return available >= entry.count;
    });
  }

  craft(recipe: Recipe): boolean {
    if (!this.canCraft(recipe)) return false;
    if (!this.canAdd(recipe.output.itemId, recipe.output.count)) return false;
    for (const entry of recipe.ingredients) {
      let remaining = entry.count;
      for (const itemId of entry.itemIds) {
        if (remaining <= 0) break;
        const taken = this.remove(itemId, remaining);
        remaining -= taken;
      }
    }
    this.add(recipe.output.itemId, recipe.output.count, recipe.output.durability);
    return true;
  }

  /** Damages the selected tool. Returns true when it broke. */
  damageSelected(amount = 1): boolean {
    const stack = this.selectedStack;
    if (!stack?.durability) return false;
    stack.durability = Math.max(0, stack.durability - amount);
    if (stack.durability > 0) return false;
    this.slots[this.selected] = null;
    return true;
  }

  /** Swaps a main-inventory slot with the selected hotbar slot. */
  swapWithSelected(slot: number): void {
    if (slot < 0 || slot >= this.slots.length || slot === this.selected) return;
    const selected = this.slots[this.selected] ?? null;
    this.slots[this.selected] = this.slots[slot] ?? null;
    this.slots[slot] = selected;
  }

  toState(): InventoryState {
    return {
      slots: this.slots.map((stack) => (stack ? { ...stack } : null)),
      selected: this.selected,
    };
  }
}

export function createStartingInventory(): InventoryModel {
  const inventory = new InventoryModel();
  inventory.add('wood_pick', 1);
  inventory.add('wood_axe', 1);
  inventory.add('wood_shovel', 1);
  inventory.add('block:torch', 8);
  inventory.add('block:planks', 16);
  inventory.add('block:stone', 16);
  inventory.add('block:glass', 8);
  inventory.add('block:wildflowers', 8);
  inventory.add('block:glowshard', 4);
  inventory.add('stick', 8);
  inventory.add('coal', 4);
  inventory.add('block:meadow', 16);
  return inventory;
}

/** Convenience helper for callers that only have a stack. */
export function damageTool(inventory: InventoryModel, slot: number, amount = 1): boolean {
  const previous = inventory.selected;
  inventory.setSelected(slot);
  const broke = inventory.damageSelected(amount);
  inventory.setSelected(previous);
  return broke;
}

/** A stable key for save files and dropped entities. */
export function stackKey(stack: ItemStack): string {
  return `${stack.itemId}:${stack.durability ?? ''}`;
}

/** Block ids that can be placed from an item. */
export function placeableBlockIds(): readonly BlockId[] {
  return blockItems
    .map((item) => item.blockId)
    .filter((id): id is BlockId => id !== undefined);
}

export { BlockIds };
