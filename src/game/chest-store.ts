/**
 * Chest contents: 27 stacks per chest, keyed by the chest block's position.
 *
 * The store is plain data, so the save writes it and the panel reads it. Every
 * read is defensive: a bad entry in a save becomes an empty chest, never a
 * crash.
 */

import type { ItemStack } from '../contracts';

export const CHEST_SLOTS = 27;

/** The starter gift, once per chest, until a player moves it out. */
export const CHEST_GIFT: readonly ItemStack[] = [
  { itemId: 'block:torch', count: 3 },
  { itemId: 'block:lantern', count: 1 },
];

const stores = new Map<string, Array<ItemStack | null>>();

export function chestKey(x: number, y: number, z: number): string {
  return `${Math.floor(x)},${Math.floor(y)},${Math.floor(z)}`;
}

function emptyChest(): Array<ItemStack | null> {
  return new Array<ItemStack | null>(CHEST_SLOTS).fill(null);
}

function isStack(value: unknown): value is ItemStack {
  if (typeof value !== 'object' || value === null) return false;
  const stack = value as Record<string, unknown>;
  return (
    typeof stack['itemId'] === 'string' &&
    stack['itemId'].length > 0 &&
    typeof stack['count'] === 'number' &&
    Number.isInteger(stack['count']) &&
    stack['count'] > 0
  );
}

/** One chest's slots, created empty on first use. */
export function chestContents(key: string): Array<ItemStack | null> {
  let slots = stores.get(key);
  if (!slots) {
    slots = emptyChest();
    stores.set(key, slots);
  }
  return slots;
}

/** True when this chest has never been opened or written. */
export function chestIsNew(key: string): boolean {
  return !stores.has(key);
}

/** Put the starter gift in a chest that has never been opened. */
export function giveStarterGift(key: string): boolean {
  if (stores.has(key)) return false;
  const slots = emptyChest();
  CHEST_GIFT.forEach((stack, index) => {
    slots[index] = { ...stack };
  });
  stores.set(key, slots);
  return true;
}

export function setChestContents(key: string, slots: Array<ItemStack | null>): void {
  const next = emptyChest();
  for (let index = 0; index < CHEST_SLOTS; index += 1) next[index] = slots[index] ?? null;
  stores.set(key, next);
}

/** Every chest with contents, for the save. */
export function chestSnapshot(): Record<string, Array<ItemStack | null>> {
  const out: Record<string, Array<ItemStack | null>> = {};
  for (const [key, slots] of stores) {
    if (slots.some((slot) => slot !== null)) out[key] = slots.map((slot) => (slot ? { ...slot } : null));
  }
  return out;
}

/** Load the chests from a save. A bad chest or stack is dropped, not thrown. */
export function restoreChests(raw: unknown): void {
  stores.clear();
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^-?\d+,-?\d+,-?\d+$/.test(key) || !Array.isArray(value)) continue;
    const slots = emptyChest();
    let any = false;
    for (let index = 0; index < CHEST_SLOTS; index += 1) {
      const entry = value[index];
      if (!isStack(entry)) continue;
      slots[index] = { itemId: entry.itemId, count: Math.min(9999, entry.count) };
      any = true;
    }
    if (any) stores.set(key, slots);
  }
}

/** The store as a list of entries, for a debug read. */
export function chestList(): Array<{ key: string; slots: Array<ItemStack | null> }> {
  return [...stores.entries()].map(([key, slots]) => ({ key, slots: slots.map((slot) => (slot ? { ...slot } : null)) }));
}

export function clearChests(): void {
  stores.clear();
}
