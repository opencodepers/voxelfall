/**
 * App persistence layer: the world save.
 */

import { saveSettings, saveWorld, SAVE_VERSION, type WorldSave } from '../game/save';
import { chestSnapshot } from '../game/chest-store';
import { AppCore } from './app-core';

export abstract class AppPersist extends AppCore {
  /** Write the settings key. Called by every settings control. */
  protected persistSettings(): void {
    saveSettings({ ...this.state.settings });
  }

  /** Debounced save after a block change. */
  protected saveSoon(): void {
    if (this.saveHandle) window.clearTimeout(this.saveHandle);
    this.saveHandle = window.setTimeout(() => {
      this.saveHandle = 0;
      void this.saveNow();
    }, 400);
  }

  protected async saveNow(): Promise<void> {
    const manager = this.manager;
    const player = this.player;
    if (!manager || !player) return;
    const save: WorldSave = {
      version: SAVE_VERSION,
      name: this.worldName,
      seed: this.seed,
      player: {
        position: { ...player.position },
        yaw: player.yaw,
        pitch: player.pitch,
      },
      timeOfDay: this.timeOfDay,
      edits: manager.getEdits(),
      inventory: this.inventoryModel.toState(),
      animals: this.animals.toSave(),
      trades: [...this.trades],
      chestOpened: this.chestOpened,
      chests: chestSnapshot(),
      savedAt: Date.now(),
    };
    const result = await saveWorld(save);
    if (!result.ok) console.warn('VOXELFALL save failed:', result.reason);
  }
}
