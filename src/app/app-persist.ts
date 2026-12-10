/**
 * App save layer: writing settings and the world back to storage.
 */

import { AppCore } from './app-core';
import { saveSettings, saveWorld, SAVE_VERSION, type WorldSave } from '../game/save';

export abstract class AppPersist extends AppCore {
  protected persistSettings(): void {
    saveSettings(this.state.settings);
  }

  protected saveSoon(): void {
    if (!this.sceneReady) return;
    window.clearTimeout(this.saveHandle);
    this.saveHandle = window.setTimeout(() => {
      void this.saveNow();
    }, 1200);
  }

  protected async saveNow(): Promise<void> {
    const manager = this.manager;
    const player = this.player;
    if (!manager || !player) return;
    const save: WorldSave = {
      version: SAVE_VERSION,
      seed: this.seed,
      player: {
        position: { ...player.position },
        yaw: player.yaw,
        pitch: player.pitch,
      },
      timeOfDay: this.timeOfDay,
      edits: manager.getEdits(),
      inventory: this.inventoryModel.toState(),
      settings: { ...this.state.settings },
      savedAt: Date.now(),
    };
    const result = await saveWorld(save);
    if (!result.ok) console.warn('VOXELFALL save failed:', result.reason);
  }
}
