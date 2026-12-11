/**
 * App screens layer: title, pause, world preparation and credits.
 */

import { ChunkManager } from '../world/chunk-manager';
import { findSpawn } from '../world/worldgen';
import { hasSave, loadWorld, saveSize, type WorldSave } from '../game/save';
import { CreditsPanel } from '../ui/credits-panel';
import { MainMenuView } from '../ui/main-menu';
import { PauseMenu } from '../ui/pause-menu';
import { AppSettings } from './app-settings';
import { DEFAULT_SEED } from './app-core';

function bytesLabel(bytes: number): string {
  return bytes >= 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${bytes} B`;
}

export abstract class AppScreens extends AppSettings {
  protected showMenu(): void {
    this.clearOverlay();
    this.menu?.dispose();
    this.hud?.dispose();
    this.hud = null;
    this.touch?.dispose();
    this.touch = null;
    this.setMode('menu');
    this.menu = new MainMenuView({
      onPlay: (seed, name) => {
        void this.play(seed, undefined, name);
      },
      onContinue: () => {
        void this.continueGame();
      },
      onSettings: () => this.openSettings(),
    });
    this.uiRoot.append(this.menu.element);
    const info = saveSize();
    if (info && info.version > 0) {
      this.menu.setStatus(`Save found · v${info.version} · ${bytesLabel(info.bytes)}`);
    }
    void hasSave().then((available) => this.menu?.setContinueAvailable(available));
  }

  protected async prepareMenuWorld(): Promise<void> {
    if (this.menuManager || this.sceneReady || this.disposed) return;
    const spawn = findSpawn(DEFAULT_SEED);
    // Aim the orbit at the village the player will spawn beside, not empty grass.
    this.menuCenter = {
      x: spawn.x - Math.sin(spawn.yaw) * 14,
      y: spawn.y + 4,
      z: spawn.z - Math.cos(spawn.yaw) * 14,
    };
    const manager = new ChunkManager(this.pool, this.renderer, DEFAULT_SEED, 4);
    this.menuManager = manager;
    try {
      await manager.ensureReady(spawn.x, spawn.z, 3, () => undefined);
      this.menuReady = true;
    } catch {
      this.menuReady = false;
    }
  }

  protected async continueGame(): Promise<void> {
    const result = await loadWorld();
    if (!result.ok || !result.save) {
      this.menu?.setStatus(result.reason ?? 'No save found.');
      return;
    }
    this.menu?.dispose();
    this.menu = null;
    await this.play(String(result.save.seed), result.save as WorldSave);
  }

  protected openPause(): void {
    if (this.overlay || !this.sceneReady) return;
    this.keys.clear();
    this.mining = false;
    this.touchMining = false;
    this.placeQueued = false;
    this.touch?.setVisible(false);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.setMode('paused');

    const info = saveSize();
    const menu = new PauseMenu({
      name: this.worldName,
      bytes: info?.bytes ?? null,
      version: info?.version ?? 0,
      onResume: () => this.resumeGame(),
      onSettings: () => {
        this.clearOverlay();
        this.openSettings();
      },
      onSave: () => {
        menu.setStatus('Saving…');
        void this.saveNow().then(() => {
          const saved = saveSize();
          menu.setStatus(saved ? `Saved · ${bytesLabel(saved.bytes)}` : 'Save failed');
        });
      },
      onTitle: () => {
        menu.setStatus('Saving…');
        void this.saveNow().then(() => this.returnToMenu());
      },
    });
    this.overlay = menu;
    this.uiRoot.append(menu.element);
  }

  protected resumeGame(): void {
    if (this.state.mode !== 'paused') return;
    this.clearOverlay();
    this.setMode('playing');
    this.syncTouchVisible();
    this.requestLock();
  }

  protected returnToMenu(): void {
    this.clearOverlay();
    this.inventory?.dispose();
    this.inventory = null;
    this.inventoryOpen = false;
    this.touch?.dispose();
    this.touch = null;
    this.hud?.dispose();
    this.hud = null;
    this.manager?.dispose();
    this.manager = null;
    this.player = null;
    this.interaction = null;
    this.mobs.clear();
    this.animals.clear();
    this.particles.clear();
    this.drops.clear();
    this.renderer.clearChunks();
    this.renderer.setMobs([]);
    this.renderer.setEntities([]);
    this.sceneReady = false;
    this.menuReady = false;
    this.showMenu();
    void this.prepareMenuWorld();
  }

  protected openCredits(): void {
    if (this.overlay) return;
    this.setMode('credits');
    const panel = new CreditsPanel(() => {
      this.clearOverlay();
      this.setMode('menu');
    });
    this.overlay = panel;
    this.uiRoot.append(panel.element);
  }
}
