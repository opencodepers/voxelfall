/**
 * Item, crafting and action probes. Each one uses the same code path the real
 * input and UI use: the frame loop mines and places, the result button crafts.
 */

import { CHUNK_HEIGHT, Events, type ItemId, type QualityPreset } from '../contracts';
import { makeStack } from '../game/items';
import { BOARD_LINES } from '../game/village-trade';
import { weather, type WeatherState } from '../game/weather';
import { saveSize } from '../game/save';
import { captureFlags } from './frame-life';
import { chestContents, chestKey } from '../game/chest-store';
import type { AppView, DebugApi } from './debug-api';

type PlayProbes = Pick<
  DebugApi,
  | 'setSelectionVisible'
  | 'hideFireSprites'
  | 'hideMotes'
  | 'setInventory'
  | 'openInventory'
  | 'setCrafting'
  | 'inventorySummary'
  | 'inventorySlots'
  | 'inventoryCount'
  | 'breakBurst'
  | 'mine'
  | 'setMining'
  | 'place'
  | 'craft'
  | 'save'
  | 'talk'
  | 'tradeYes'
  | 'panel'
  | 'closePanel'
  | 'tradeState'
  | 'boardLines'
  | 'setTime'
  | 'setWeather'
  | 'preset'
  | 'settle'
  | 'waitBuilt'
  | 'findCave'
  | 'openChest'
  | 'chestAt'
  | 'moveItem'
  | 'findBlocks'
>;

export function createPlayProbes(view: AppView): PlayProbes {
  return {
    setSelectionVisible: (visible) => {
      view.renderer.setBlockSelectionVisible?.(visible);
      return true;
    },
    hideFireSprites: (hidden) => {
      captureFlags.hideFireSprites = hidden;
      return captureFlags.hideFireSprites;
    },
    hideMotes: (hidden) => {
      captureFlags.hideMotes = hidden;
      return captureFlags.hideMotes;
    },
    setInventory: (stacks) => {
      const model = view.inventoryModel;
      model.slots.fill(null);
      stacks.slice(0, model.slots.length).forEach((entry, index) => {
        if (entry) model.slots[index] = makeStack(entry.itemId, entry.count);
      });
      view.syncHotbar();
      return true;
    },
    openInventory: (open, size = 2) => {
      if (!open) {
        if (view.inventoryOpen) view.closeInventory();
        return false;
      }
      if (view.inventoryOpen) view.closeInventory();
      view.openInventory(size);
      return view.inventoryOpen;
    },
    setCrafting: (items) => {
      const inventoryView = view.inventory;
      if (!inventoryView) return false;
      inventoryView.setCrafting(
        items.map((entry) =>
          entry ? { itemId: entry.itemId as ItemId, count: entry.count } : null,
        ),
      );
      return true;
    },
    inventorySummary: () => {
      const stacks = view.inventoryModel.slots.filter((stack) => stack !== null);
      return {
        slots: view.inventoryModel.slots.length,
        filled: stacks.length,
        kinds: new Set(stacks.map((stack) => stack?.itemId)).size,
      };
    },
    inventorySlots: () => view.inventoryModel.slots.map((stack) => stack?.itemId ?? null),
    inventoryCount: (itemId) => view.inventoryModel.count(itemId),
    breakBurst: (name, x, y, z) => {
      const definition = view.registry.byName(name);
      if (!definition) return false;
      view.events.emit(Events.BlockBroken, { blockId: definition.id, position: { x, y, z } });
      return true;
    },
    mine: async (milliseconds = 900) => {
      if (!view.player) return false;
      if (view.inventoryOpen) view.closeInventory();
      view.mining = true;
      await new Promise((resolve) => window.setTimeout(resolve, milliseconds));
      view.mining = false;
      return true;
    },
    setMining: (on) => {
      if (!view.player) return false;
      if (on && view.inventoryOpen) view.closeInventory();
      view.mining = on;
      return view.mining === on;
    },
    place: () => {
      if (!view.player || view.inventoryOpen) return false;
      view.placeQueued = true;
      return true;
    },
    craft: () => {
      const button = document.querySelector<HTMLButtonElement>('.vf-craft__result');
      if (!button || !button.classList.contains('is-ready')) return false;
      button.click();
      return true;
    },
    save: async () => {
      await view.saveNow();
      return saveSize();
    },
    talk: () => {
      // The real key path: the same handler a player's E press reaches.
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }));
      return Boolean(document.querySelector('.vf-offer'));
    },
    tradeYes: () => {
      const button = document.querySelector<HTMLButtonElement>('[data-action="offer-yes"]');
      if (!button || button.disabled) return false;
      button.click();
      return true;
    },
    panel: () => {
      const element = document.querySelector('.vf-offer');
      if (!element) return null;
      const yes = element.querySelector<HTMLButtonElement>('[data-action="offer-yes"]');
      return {
        title: element.querySelector('.vf-offer__head')?.textContent?.trim() ?? '',
        message: element.querySelector('[data-offer-message]')?.textContent?.trim() ?? '',
        canTrade: Boolean(yes && !yes.disabled),
      };
    },
    closePanel: () => {
      const button = document.querySelector<HTMLButtonElement>('[data-action="offer-close"]');
      if (!button) return false;
      button.click();
      return true;
    },
    tradeState: () => view.tradeState(),
    boardLines: () => [...BOARD_LINES],
    setTime: (hours) => {
      view.timeOfDay = (((hours / 24) % 1) + 1) % 1;
      view.state.timeOfDay = view.timeOfDay;
      return view.timeOfDay;
    },
    setWeather: (name) => {
      weather.force(name as WeatherState);
      return weather.label();
    },
    preset: (name) => {
      view.renderer.setQualityPreset(name as QualityPreset);
      return name;
    },
    settle: async (x, z, radius = 2) => {
      const manager = view.manager;
      if (!manager) return false;
      await manager.ensureReady(x, z, radius, () => undefined);
      manager.update(x, z);
      return true;
    },
    waitBuilt: async (x, z, timeoutMs = 120000) => {
      const cx = Math.floor(x / 16);
      const cz = Math.floor(z / 16);
      const started = Date.now();
      // The manager itself may not exist yet after a reload, so wait for it too.
      for (;;) {
        const manager = view.manager;
        if (manager && manager.isChunkLoaded(x, z)) {
          return { x: cx, z: cz, loaded: manager.stats.loaded, ms: Date.now() - started };
        }
        if (Date.now() - started > timeoutMs) {
          const seen = manager
            ? `loaded ${manager.stats.loaded}, rendered ${manager.stats.rendered}`
            : 'no chunk manager';
          throw new Error(`waitBuilt: chunk ${cx},${cz} not built after ${timeoutMs} ms (${seen})`);
        }
        await new Promise((done) => window.setTimeout(done, 100));
      }
    },
    openChest: (x, y, z) => {
      const open = view.openChest;
      if (!open) return false;
      open.call(view, { x, y, z });
      return true;
    },
    chestAt: (x, y, z) =>
      chestContents(chestKey(x, y, z)).map((stack) => (stack ? { itemId: stack.itemId, count: stack.count } : null)),
    moveItem: (from, to) => {
      const slot = Number.parseInt(to.slice(to.indexOf(':') + 1), 10);
      if (from.startsWith('inv:')) {
        const item = view.inventoryModel.slots[slot];
        if (!item) return false;
        const key = view.chestOpenKey?.() ?? '';
        if (!key) return false;
        const chest = chestContents(key);
        const free = chest.findIndex((entry) => entry === null);
        if (free < 0) return false;
        chest[free] = { itemId: item.itemId, count: item.count };
        view.inventoryModel.remove(item.itemId, item.count);
      } else {
        const key = view.chestOpenKey?.() ?? '';
        const chest = chestContents(key);
        const item = chest[slot];
        if (!item) return false;
        const left = view.inventoryModel.add(item.itemId, item.count);
        chest[slot] = left > 0 ? { itemId: item.itemId, count: left } : null;
      }
      view.syncHotbar?.();
      view.saveSoon?.();
      return true;
    },
    findCave: () => {
      const manager = view.manager;
      if (!manager) return null;
      const spawn = view.spawnPoint;
      const air = (x: number, y: number, z: number) => manager.getBlock(x, y, z) === 0;
      const solid = (x: number, y: number, z: number) => manager.getBlock(x, y, z) !== 0;
      const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (let radius = 6; radius <= 46; radius += 2) {
        for (let step = 0; step < 60; step += 1) {
          const angle = (step / 60) * Math.PI * 2;
          const x = Math.round(spawn.x + Math.cos(angle) * radius);
          const z = Math.round(spawn.z + Math.sin(angle) * radius);
          for (let y = 6; y <= 24; y += 1) {
            if (!air(x, y, z) || !air(x, y + 1, z)) continue;
            if (!solid(x, y + 2, z) || !solid(x, y - 1, z)) continue;
            for (const [dx, dz] of dirs) {
              if (!air(x + dx, y, z + dz) || !air(x + dx * 2, y, z + dz * 2)) continue;
              if (!solid(x + dx * 3, y, z + dz * 3)) continue;
              return {
                x,
                y,
                z,
                ahead: { dx, dz },
                torch: { x: x + dx * 3, y, z: z + dz * 3 },
              };
            }
          }
        }
      }
      return null;
    },
    findBlocks: (names, centreX, centreZ, radius) => {
      const manager = view.manager;
      if (!manager) return [];
      const wanted = new Map<number, string>();
      for (let id = 1; id < 64; id += 1) {
        const definition = view.registry.get(id);
        if (definition && names.includes(definition.name)) wanted.set(id, definition.name);
      }
      const hits: Array<{ name: string; x: number; y: number; z: number }> = [];
      const cx = Math.floor(centreX);
      const cz = Math.floor(centreZ);
      for (let dz = -radius; dz <= radius; dz += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          const x = cx + dx;
          const z = cz + dz;
          const surface = manager.surfaceY(x, z);
          const top = Math.min(CHUNK_HEIGHT - 1, surface + 24);
          for (let y = Math.max(1, surface - 2); y <= top; y += 1) {
            const name = wanted.get(manager.getBlock(x, y, z));
            if (name) hits.push({ name, x, y, z });
          }
        }
      }
      return hits;
    },
  };
}
