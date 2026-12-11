/**
 * Village trade rules: two offers, two trades per villager, one chest gift and
 * the board lines. Pure logic, no DOM and no Three, so the trade check runs
 * this file directly.
 */

import type { ItemId, ItemStack } from '../contracts';

export interface Offer {
  readonly give: { readonly itemId: ItemId; readonly count: number };
  readonly get: { readonly itemId: ItemId; readonly count: number };
}

/** The first offer: four logs for one blanket. */
export const LOG_OFFER: Offer = {
  give: { itemId: 'block:timber', count: 4 },
  get: { itemId: 'block:blanket_rose', count: 1 },
};

/** The second offer: two stone for one lantern. */
export const LANTERN_OFFER: Offer = {
  give: { itemId: 'block:stone', count: 2 },
  get: { itemId: 'block:lantern', count: 1 },
};

/** A villager trades twice, then has nothing more today. */
export const MAX_TRADES = 2;

/** The starter gift in the house chest. */
export const CHEST_GIFT: readonly ItemStack[] = [
  { itemId: 'block:torch', count: 3 },
  { itemId: 'block:lantern', count: 1 },
];

/** The village name and the three board lines. */
export const VILLAGE_NAME = 'Mossbrook';
export const BOARD_LINES: readonly string[] = [VILLAGE_NAME, 'trade with the folk', 'mind the fire'];

/** How close the player must be to talk or to open the chest. */
export const TALK_RANGE = 3;
export const CHEST_RANGE = 3;

/** Villagers alternate the two offers, so a village shows both. */
export function offerFor(index: number): Offer {
  return index % 2 === 0 ? LOG_OFFER : LANTERN_OFFER;
}

export type TradeOutcome = 'ok' | 'few' | 'done';

/** What a trade attempt would do, without touching the inventory. */
export function tradeOutcome(
  count: (itemId: ItemId) => number,
  trades: number,
  index: number,
): TradeOutcome {
  if (trades >= MAX_TRADES) return 'done';
  const offer = offerFor(index);
  return count(offer.give.itemId) >= offer.give.count ? 'ok' : 'few';
}

/** The line a villager says when the player has too few items. */
export function shortLine(index: number): string {
  const offer = offerFor(index);
  return `Bring me ${offer.give.count} ${offer.give.itemId.replace('block:', '').replace('_', ' ')}.`;
}

/** The line a villager says once both trades are done. */
export function doneLine(): string {
  return 'Nothing more today. Mind the fire.';
}

/** The greeting line, one per villager, so they do not all sound the same. */
export function greeting(index: number): string {
  const lines = [
    'Good day. The lane is quiet and the kettle is warm.',
    'You walk far. Sit a while by the fire.',
    'The roof holds. That is enough for me.',
  ];
  return lines[index % lines.length] ?? lines[0]!;
}

/** The gift a chest gives: the starter gift once, then nothing. */
export function chestGift(opened: boolean): readonly ItemStack[] {
  return opened ? [] : CHEST_GIFT;
}

/**
 * The panel gate. While a panel is open the mouse must not turn the camera and
 * the player must not move.
 */
export function panelGate(open: boolean): { look: boolean; move: boolean } {
  return { look: !open, move: !open };
}

/** A trade count list of the right length, filled from a save or from zero. */
export function tradeCounts(saved?: readonly number[]): number[] {
  const counts = [0, 0, 0];
  if (!saved) return counts;
  for (let index = 0; index < counts.length; index += 1) {
    const value = saved[index];
    counts[index] = typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(99, Math.floor(value))) : 0;
  }
  return counts;
}
