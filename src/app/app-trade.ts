/**
 * App trade layer: talk to a villager, open the house chest, and the panel gate
 * that stops the camera and the walk while a panel is open.
 *
 * The rules live in `game/village-trade.ts`; this layer only moves items, keeps
 * the trade counts and writes the save.
 */

import type * as THREE from 'three';
import { audio } from '../audio/audio';
import { itemName } from '../game/items';
import {
  CHEST_GIFT,
  MAX_TRADES,
  TALK_RANGE,
  chestGift,
  doneLine,
  greeting,
  offerFor,
  shortLine,
  tradeOutcome,
} from '../game/village-trade';
import { BlockIds } from '../world/blocks';
import { attachBoardLabel, removeBoardLabel } from '../render/board-label';
import { OfferPanel, type OfferPanelOptions } from '../ui/offer-panel';
import { villagerInView, villageSitePoint } from './frame-life';
import { AppInventory } from './app-inventory';

export abstract class AppTrade extends AppInventory {
  private offerPanel: OfferPanel | null = null;
  private panelVillager = -1;
  private boardLabel: THREE.Mesh | null = null;

  /** E: talk, open the chest, or fall back to the inventory. */
  protected override tryInteract(): void {
    if (this.panelOpen) {
      this.closePanel();
      return;
    }
    const villager = this.villagerInView();
    if (villager !== null) {
      this.openVillager(villager);
      return;
    }
    if (this.chestInView()) {
      this.openChest();
      return;
    }
    this.toggleInventory();
  }

  /** The villager the player looks at within talk range, or null. */
  protected villagerInView(): number | null {
    const player = this.player;
    if (!player) return null;
    return villagerInView(player.eyePosition(), player.lookDirection(), TALK_RANGE);
  }

  /** True when a chest block sits on the look ray within reach. */
  protected chestInView(): boolean {
    const player = this.player;
    const manager = this.manager;
    if (!player || !manager) return false;
    const eye = player.eyePosition();
    const direction = player.lookDirection();
    for (let step = 0.4; step <= TALK_RANGE; step += 0.4) {
      const x = Math.floor(eye.x + direction.x * step);
      const y = Math.floor(eye.y + direction.y * step);
      const z = Math.floor(eye.z + direction.z * step);
      if (manager.getBlock(x, y, z) === BlockIds.chest) return true;
    }
    return false;
  }

  protected openVillager(index: number): void {
    const offer = offerFor(index);
    const trades = this.trades[index] ?? 0;
    const outcome = tradeOutcome((id) => this.inventoryModel.count(id), trades, index);
    this.panelVillager = index;
    this.showPanel({
      title: 'Villager',
      lines: [greeting(index)],
      give: {
        icon: this.hotbarIconFor(offer.give.itemId),
        label: itemName(offer.give.itemId),
        count: offer.give.count,
      },
      get: {
        icon: this.hotbarIconFor(offer.get.itemId),
        label: itemName(offer.get.itemId),
        count: offer.get.count,
      },
      yesLabel: 'Trade',
      enabled: outcome === 'ok',
      message: outcome === 'done' ? doneLine() : outcome === 'few' ? shortLine(index) : 'A fair trade.',
      onYes: () => this.doTrade(),
      onClose: () => this.closePanel(),
    });
  }

  /** One trade: take the goods, give the reward, count it and save. */
  protected doTrade(): void {
    const index = this.panelVillager;
    if (index < 0) return;
    const offer = offerFor(index);
    const trades = this.trades[index] ?? 0;
    const outcome = tradeOutcome((id) => this.inventoryModel.count(id), trades, index);
    if (outcome !== 'ok') {
      this.offerPanel?.setMessage(outcome === 'done' ? doneLine() : shortLine(index));
      this.offerPanel?.setEnabled(false);
      return;
    }
    this.inventoryModel.remove(offer.give.itemId, offer.give.count);
    this.inventoryModel.add(offer.get.itemId, offer.get.count);
    this.trades[index] = trades + 1;
    this.syncHotbar();
    this.saveSoon();
    audio.chime();
    const left = MAX_TRADES - this.trades[index]!;
    this.offerPanel?.setMessage(
      left > 0 ? `Taken. ${left} more trade${left === 1 ? '' : 's'} today.` : doneLine(),
    );
    this.offerPanel?.setEnabled(left > 0 && this.inventoryModel.count(offer.give.itemId) >= offer.give.count);
  }

  protected openChest(): void {
    const gift = chestGift(this.chestOpened);
    const first = gift[0] ?? CHEST_GIFT[0]!;
    this.panelVillager = -1;
    this.showPanel({
      title: 'Chest',
      lines: [this.chestOpened ? 'The chest is empty.' : 'A starter gift, left for a traveller.'],
      give: null,
      get: {
        icon: this.hotbarIconFor(first.itemId),
        label: 'Torches and a lantern',
        count: 3,
      },
      yesLabel: 'Take the gift',
      enabled: !this.chestOpened,
      message: this.chestOpened ? 'You already took it.' : '3 torches and 1 lantern.',
      onYes: () => this.takeGift(),
      onClose: () => this.closePanel(),
    });
  }

  /** The chest gift, once. A reload keeps it taken. */
  protected takeGift(): void {
    const gift = chestGift(this.chestOpened);
    if (gift.length === 0) {
      this.offerPanel?.setMessage('You already took it.');
      this.offerPanel?.setEnabled(false);
      return;
    }
    for (const stack of gift) this.inventoryModel.add(stack.itemId, stack.count);
    this.chestOpened = true;
    this.syncHotbar();
    this.saveSoon();
    audio.chime();
    this.offerPanel?.setMessage('You take 3 torches and a lantern.');
    this.offerPanel?.setEnabled(false);
  }

  protected showPanel(options: OfferPanelOptions): void {
    this.offerPanel?.dispose();
    this.offerPanel = new OfferPanel(options);
    this.panelOpen = true;
    this.mining = false;
    this.placeQueued = false;
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.uiRoot.append(this.offerPanel.element);
  }

  protected override closePanel(): void {
    this.offerPanel?.dispose();
    this.offerPanel = null;
    this.panelVillager = -1;
    this.panelOpen = false;
    this.requestLock();
  }

  /** Restore the trade counts and the chest flag from a save. */
  protected restoreTradeState(trades: readonly number[] | undefined, chestOpened: boolean | undefined): void {
    this.trades = [0, 0, 0];
    for (let index = 0; index < this.trades.length; index += 1) {
      const value = trades?.[index];
      this.trades[index] = typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
    }
    this.chestOpened = chestOpened === true;
  }

  /** Hang the board text once the village is known. */
  protected syncBoardLabel(): void {
    if (this.boardLabel) return;
    const site = villageSitePoint();
    if (!site) return;
    this.boardLabel = attachBoardLabel(
      this.renderer,
      { x: site.x + 3.13, y: site.y + 3.5, z: site.z + 3.13 },
      { x: site.x + 0.5, y: site.y + 3.5, z: site.z + 0.5 },
    );
  }

  /** Public read of the trade state, for the debug hook and the play-through. */
  tradeState(): { trades: number[]; chestOpened: boolean; panelOpen: boolean } {
    return { trades: [...this.trades], chestOpened: this.chestOpened, panelOpen: this.panelOpen };
  }

  protected clearBoardLabel(): void {
    removeBoardLabel(this.renderer, this.boardLabel);
    this.boardLabel = null;
  }
}
