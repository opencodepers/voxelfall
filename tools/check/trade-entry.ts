/**
 * Thin re-export shim so tools/check can bundle the trade rules, the inventory
 * model and the save reader with esbuild, without the app, the DOM or Three.
 */

export {
  LOG_OFFER,
  LANTERN_OFFER,
  MAX_TRADES,
  CHEST_GIFT,
  VILLAGE_NAME,
  BOARD_LINES,
  TALK_RANGE,
  CHEST_RANGE,
  offerFor,
  tradeOutcome,
  shortLine,
  doneLine,
  greeting,
  chestGift,
  panelGate,
  tradeCounts,
} from '../../src/game/village-trade';
export type { Offer, TradeOutcome } from '../../src/game/village-trade';
export { InventoryModel, makeStack, itemName } from '../../src/game/items';
export { saveWorld, loadWorld, SAVE_VERSION } from '../../src/game/save';
export type { WorldSave } from '../../src/game/save';
