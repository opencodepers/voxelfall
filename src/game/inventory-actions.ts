/**
 * Inventory moves shared by the hotbar, the inventory screen and placement.
 * All moves work on whole stacks.
 */

import { HOTBAR_SIZE, InventoryModel, itemMaxStack } from './items';

/** Swap two slots, so a picked stack lands where the player clicked. */
export function moveStack(inventory: InventoryModel, from: number, to: number): boolean {
  if (from === to || from < 0 || to < 0) return false;
  const slots = inventory.slots;
  if (from >= slots.length || to >= slots.length) return false;
  const moving = slots[from] ?? null;
  if (!moving) return false;
  slots[from] = slots[to] ?? null;
  slots[to] = moving;
  return true;
}

/**
 * Shift-click: send a stack to the other half. Hotbar goes to the backpack,
 * backpack goes to the hotbar. Same-item room is filled first.
 */
export function quickMove(inventory: InventoryModel, slot: number): boolean {
  const slots = inventory.slots;
  const stack = slots[slot];
  if (!stack) return false;
  const toHotbar = slot >= HOTBAR_SIZE;
  const start = toHotbar ? 0 : HOTBAR_SIZE;
  const end = toHotbar ? HOTBAR_SIZE : slots.length;
  const limit = itemMaxStack(stack.itemId);

  for (let index = start; index < end; index += 1) {
    const target = slots[index];
    if (!target || target.itemId !== stack.itemId) continue;
    const room = limit - target.count;
    if (room <= 0) continue;
    const moved = Math.min(room, stack.count);
    target.count += moved;
    stack.count -= moved;
    if (stack.count <= 0) {
      slots[slot] = null;
      return true;
    }
  }

  for (let index = start; index < end; index += 1) {
    if (slots[index]) continue;
    slots[index] = stack;
    slots[slot] = null;
    return true;
  }
  return false;
}

/** Placement takes one item from the selected stack only. */
export function takeOneSelected(inventory: InventoryModel): boolean {
  const stack = inventory.slots[inventory.selected];
  if (!stack) return false;
  stack.count -= 1;
  if (stack.count <= 0) inventory.slots[inventory.selected] = null;
  return true;
}
