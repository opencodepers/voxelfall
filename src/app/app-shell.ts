/**
 * App shell: owns the renderer, the chunk manager, the player and the screens.
 * Menu -> loading -> playing; pointer lock drives mouse look; the day clock
 * advances while the world is being played.
 */

import { Events } from '../contracts';
import { ChunkManager } from '../world/chunk-manager';
import { findSpawn, type SpawnPoint } from '../world/worldgen';
import { Player } from '../player/player';
import { BlockInteraction } from '../player/interaction';
import { audio } from '../audio/audio';
import { restoreChests } from '../game/chest-store';
import { createStartingInventory, InventoryModel } from '../game/items';
import { canHarvest, dropFor, toolHint } from '../game/tools';
import { takeOneSelected } from '../game/inventory-actions';
import type { WorldSave } from '../game/save';
import { HudView } from '../ui/hud-view';
import { LoadingView } from '../ui/loading-view';
import { AppLifecycle } from './app-lifecycle';
import { DEFAULT_SEED, MAX_HEALTH, START_TIME_OF_DAY, parseSeed, wait } from './app-core';

export { DAY_LENGTH_SECONDS, START_TIME_OF_DAY } from './app-core';

export abstract class AppShell extends AppLifecycle {
  protected async play(seedInput: string, save?: WorldSave, name?: string): Promise<void> {
    if (this.state.mode === 'loading' || this.sceneReady) return;
    this.seed = save?.seed ?? parseSeed(seedInput);
    this.worldName = (save?.name ?? name ?? 'My valley').trim().slice(0, 24) || 'My valley';
    this.state.seed = this.seed;
    this.state.hotbar = [...this.state.hotbar];
    this.inventoryModel = save ? new InventoryModel(save.inventory) : createStartingInventory();
    this.state.inventory = this.inventoryModel.toState();
    this.health = MAX_HEALTH;
    this.maxHealth = MAX_HEALTH;

    this.menu?.dispose();
    this.menu = null;
    this.clearOverlay();
    this.clearBoardLabel();
    // A saved world always builds its own manager. The menu world is only ever
    // reused for a fresh world at the default seed: a manager that has already
    // streamed a ring, been played and then asked for a second ring can stall
    // at its column load, and that is what a reload plus Continue used to hit.
    const reuseMenuWorld = !save && this.menuManager !== null && this.seed === DEFAULT_SEED;
    if (!reuseMenuWorld) {
      this.menuManager?.dispose();
      this.menuManager = null;
      this.renderer.clearChunks();
    }
    this.setMode('loading');
    this.state.loading = { active: true, progress: 0, stage: 'Finding a valley', detail: 'Reading the seed' };

    this.loadingView = new LoadingView();
    this.loadingView.update(0, this.state.loading.stage, this.state.loading.detail);
    this.uiRoot.append(this.loadingView.element);

    void audio.init();
    this.requestLock();

    const startedAt = performance.now();
    // Boot stages with times, so a slow or stuck start names its own step.
    const mark = (label: string): void => {
      if (typeof window !== 'undefined' && window.location.search.includes('debug=1')) {
        console.log(`[boot] ${label} +${Math.round(performance.now() - startedAt)} ms`);
      }
    };
    mark(`start seed ${this.seed} save ${Boolean(save)} reuse ${this.menuManager !== null && this.seed === DEFAULT_SEED}`);
    try {
      await wait(80);
      const spawn: SpawnPoint = findSpawn(this.seed);
      this.spawnPoint = spawn;
      this.currentBiome = spawn.biome;

      this.loadingView?.update(0.08, 'Raising the valley', 'Streaming the first columns');
      const manager = reuseMenuWorld && this.menuManager
        ? this.menuManager
        : new ChunkManager(this.pool, this.renderer, this.seed, this.state.settings.renderDistance);
      if (reuseMenuWorld) this.menuManager = null;
      manager.setRenderDistance(this.state.settings.renderDistance);
      this.manager = manager;

      const target = save?.player.position ?? { x: spawn.x, y: spawn.y, z: spawn.z };
      // A 60 s guard turns the next stall into one line with the stage and the
      // column it stopped on.
      let lastReady = 0;
      let lastTotal = 0;
      const guard = window.setTimeout(() => {
        if (window.location.search.includes('debug=1')) {
                    const ring = manager.ringState();
          console.log(
            `[boot] stalled at "columns ready": stage ${ring.stage}, ${ring.done} of ${ring.total} columns, ` +
              `rings started ${ring.started}, finished ${ring.finished}, abandoned ${ring.abandoned}`,
          );
        }
      }, 60000);
      try {
        // The loading page updates at most ten times a second: a DOM write per
        // column would pull the main thread off the ring for no reason.
        let lastUi = 0;
        await manager.ensureReady(target.x, target.z, 2, (progress, ready, total) => {
          lastReady = ready;
          lastTotal = total;
          const now = performance.now();
          if (now - lastUi < 100) return;
          lastUi = now;
          const percent = 0.08 + progress * 0.84;
          this.loadingView?.update(percent, 'Raising the valley', `${ready} of ${total} columns`);
        });
      } finally {
        window.clearTimeout(guard);
      }
      mark(`columns ready (${lastReady} of ${lastTotal})`);

      if (save) {
        manager.applyEdits(save.edits);
        this.animals.restore(save.animals);
        this.restoreTradeState(save.trades, save.chestOpened);
        restoreChests(save.chests);
      } else {
        this.restoreTradeState(undefined, false);
        restoreChests(undefined);
      }

      this.loadingView?.update(0.94, 'Settling the ground', 'Clearing the spawn glade');
      if (!save) {
        const surface = Math.floor(spawn.y) - 1;
        manager.clearSpawnArea(spawn.x, spawn.z, surface, 3, 8);
      }
      manager.update(target.x, target.z);
      await wait(450);

      const player = new Player(
        manager,
        this.registry,
        { x: target.x, y: target.y, z: target.z },
        save?.player.yaw ?? spawn.yaw,
        this.state.settings.fov,
      );
      player.pitch = save?.player.pitch ?? -0.12;
      this.player = player;
      mark('player placed');
      this.lastPosition = { ...player.position };

      this.interaction = new BlockInteraction(this.registry, manager, (kind, blockId, position) => {
        const definition = this.registry.get(blockId);
        const label = definition?.displayName ?? 'Block';
        let full = false;
        if (kind === 'break') {
          const profile = this.currentProfile();
          const harvested = definition ? canHarvest(definition, profile) : false;
          const itemId = harvested && definition ? dropFor(definition) : null;
          if (itemId) full = this.inventoryModel.add(itemId, 1) > 0;
          if (this.inventoryModel.selectedStack?.durability !== undefined) {
            const broke = this.inventoryModel.damageSelected(1);
            if (broke) this.hud?.showNotice('Your tool broke');
          }
          audio.breakBlock(definition?.sound ?? 'stone');
          this.syncHotbar();
          this.saveSoon();
        } else {
          takeOneSelected(this.inventoryModel);
          audio.place(definition?.sound ?? 'stone');
          this.syncHotbar();
          this.saveSoon();
        }
        this.events.emit(kind === 'break' ? Events.BlockBroken : Events.BlockPlaced, { blockId, position });
        const hint = kind === 'break' && definition ? toolHint(definition, this.currentProfile()) : null;
        this.hud?.showNotice(
          full
            ? 'Inventory full'
            : hint
              ? hint
              : kind === 'break'
                ? definition && !canHarvest(definition, this.currentProfile())
                  ? `Mined ${label} · no drop`
                  : `Mined ${label}`
                : `Placed ${label}`,
        );
      });

      this.timeOfDay = save?.timeOfDay ?? START_TIME_OF_DAY;
      this.state.timeOfDay = this.timeOfDay;
      this.state.player = {
        position: { ...player.position },
        yaw: player.yaw,
        pitch: player.pitch,
        onGround: false,
        selectedSlot: this.inventoryModel.selected,
        flying: false,
        sprinting: false,
        sneaking: false,
        inWater: false,
        eyeHeight: 1.62,
      };

      this.loadingView?.dispose();
      this.loadingView = null;
      this.state.loading = { active: false, progress: 1, stage: 'World ready', detail: '' };
      this.sceneReady = true;

      this.hud = new HudView({
        atlas: this.atlasView,
        registry: this.registry,
        hotbar: this.state.hotbar,
        seed: this.seed,
        inventory: this.inventoryModel,
        onSelect: (slot) => this.selectSlot(slot),
      });
      this.hud.setSelected(this.inventoryModel.selected);
      this.hud.setHealth(this.health, this.maxHealth);
      this.hud.setTool(this.currentTool());
      this.hud.setClock(this.timeOfDay);
      this.uiRoot.append(this.hud.element);
      this.syncHotbar();

      this.createTouchControls();
      this.setMode('playing');
      this.renderer.setBlockSelection(null);
      this.hud.showNotice(this.inputHint());

      this.events.emit(Events.LoadingComplete, {
        elapsedMs: performance.now() - startedAt,
        chunks: manager.stats.rendered,
      });
    } catch (error) {
      this.loadingView?.dispose();
      this.loadingView = null;
      this.manager?.dispose();
      this.manager = null;
      this.state.loading = { active: false, progress: 0, stage: '', detail: '' };
      this.showError(error);
      this.showMenu();
    }
  }
}
