/**
 * Frame HUD layer: the menu camera and the HUD refresh.
 *
 * Part of the frame chain: the loop in `frame-loop.ts` extends this.
 */

import type { CameraFrame } from '../contracts';
import { START_TIME_OF_DAY } from './app-core';
import { AppShell } from './app-shell';

export abstract class FrameHud extends AppShell {
  protected updateHud(force = false): void {
    if (!this.hud || !this.player) return;
    const info = this.renderer.info;
    this.state.stats = {
      fps: info.fps,
      frameMs: info.frameMs,
      triangles: info.triangles,
      drawCalls: info.drawCalls,
      chunksVisible: info.chunksVisible,
    };
    this.hud.setStats(this.state.stats);
    this.hud.setClock(this.timeOfDay);
    this.hud.setPosition(this.player.position, this.currentBiome);
    this.hud.setMode(this.player.flying, this.player.sneaking, this.player.inWater);
    this.hud.setHealth(this.health, this.maxHealth);
    if (force) this.hud.setSelected(this.inventoryModel.selected);

    this.state.player = {
      ...this.state.player,
      position: { ...this.player.position },
      yaw: this.player.yaw,
      pitch: this.player.pitch,
      onGround: this.player.onGround,
      flying: this.player.flying,
      sprinting: this.player.sprinting,
      sneaking: this.player.sneaking,
      inWater: this.player.inWater,
      selectedSlot: this.inventoryModel.selected,
    };
    this.state.timeOfDay = this.timeOfDay;
    this.state.inventory = this.inventoryModel.toState();
    this.state.health = this.health;
    this.state.maxHealth = this.maxHealth;
  }

  protected menuFrame(dt: number): void {
    const angle = this.elapsed * 0.035;
    const center = this.menuCenter;
    const camera: CameraFrame = {
      position: {
        x: center.x + Math.cos(angle) * 30,
        y: center.y + 14,
        z: center.z + Math.sin(angle) * 30,
      },
      target: { x: center.x, y: center.y + 1, z: center.z },
      fov: 64,
      near: 0.1,
      far: 420,
    };
    if (this.menuReady && this.menuManager) {
      this.menuManager.update(center.x, center.z);
    }
    this.renderer.renderFrame({ dt, elapsed: this.elapsed, camera, timeOfDay: START_TIME_OF_DAY });
  }
}
