/**
 * Frame HUD layer: the menu camera, the HUD refresh and the F3 readout.
 *
 * Part of the frame chain: the loop in `frame-loop.ts` extends this.
 */

import type { CameraFrame, QualityPreset } from '../contracts';
import { weather } from '../game/weather';
import { QUALITY_PRESETS, qualityConfig } from '../render/quality';
import { drawPerfOverlay, perfOverlaySize, type PerfOverlayData } from '../ui/perf-overlay';
import { setStreamRadius } from '../world/stream-radius';
import { AutoQuality } from './auto-quality';
import { START_TIME_OF_DAY } from './app-core';
import { AppShell } from './app-shell';

/**
 * ?quality=high holds that preset for the whole session and switches the
 * adaptive stepper off, so a capture shows the look at one fixed quality.
 */
function qualityLockFromUrl(): QualityPreset | null {
  const name = new URLSearchParams(window.location.search).get('quality');
  if (!name) return null;
  return name in QUALITY_PRESETS ? (name as QualityPreset) : null;
}

export abstract class FrameHud extends AppShell {
  /** Adaptive quality: one step up or down at a time, never faster than 2 s. */
  protected readonly autoQuality = new AutoQuality(this.renderer.quality);
  /** Fixed preset from ?quality=, or null to let the stepper decide. */
  protected readonly qualityLock = qualityLockFromUrl();
  /** True once the fixed preset has been applied. */
  protected qualityLockApplied = false;
  /**
   * The lock is written into the settings before a world is built, so the load
   * phase fills the locked preset's ring and no player sees it fill in later.
   */
  protected readonly lockDistance = this.applyLockedSettings();
  /** F3 readout, off by default and only shown in a debug build. */
  protected debugOverlay = false;
  private overlayCanvas: HTMLCanvasElement | null = null;
  private overlayContext: CanvasRenderingContext2D | null = null;

  /** Toggles the F3 readout. Does nothing unless the debug flag is on. */
  protected toggleDebugOverlay(): void {
    if (!this.debugOverlay && !this.debugEnabled()) {
      this.hud?.showNotice('Debug overlay needs ?debug=1');
      return;
    }
    this.debugOverlay = !this.debugOverlay;
    if (this.debugOverlay && !this.overlayCanvas) {
      const size = perfOverlaySize(1);
      const canvas = document.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      canvas.style.cssText = `position:fixed;left:10px;top:10px;width:${size.width}px;height:${size.height}px;pointer-events:none;z-index:40`;
      this.uiRoot.append(canvas);
      this.overlayCanvas = canvas;
      this.overlayContext = canvas.getContext('2d');
    }
    if (this.overlayCanvas) this.overlayCanvas.style.display = this.debugOverlay ? 'block' : 'none';
  }

  private debugEnabled(): boolean {
    return new URLSearchParams(window.location.search).has('debug');
  }

  private applyLockedSettings(): number {
    if (!this.qualityLock) return 0;
    const config = qualityConfig(this.qualityLock);
    this.state.settings.quality = this.qualityLock;
    this.state.settings.renderDistance = config.viewDistance;
    this.state.settings.ssao = config.ssao;
    return config.viewDistance;
  }

  /** Applies an adaptive step through the same path the settings panel uses. */
  protected applyAutoQuality(preset: QualityPreset): void {
    this.renderer.setQualityPreset(preset);
    const config = qualityConfig(preset);
    this.state.settings.quality = preset;
    this.state.settings.renderDistance = config.viewDistance;
    this.state.settings.ssao = config.ssao;
    this.renderer.setSSAO(config.ssao);
    // The radius must reach the fog, or the world ends in visible air.
    if (this.manager) setStreamRadius(this.manager, config.viewDistance);
    this.hud?.showNotice(`Quality: ${config.label}`);
    this.persistSettings();
  }

  /**
   * Holds the streaming radius at the current preset's distance. The frame loop
   * calls this every frame, so no caller can leave the radius stale: the
   * manager streams the ring that differs and drops the rest.
   */
  protected syncStreamRadius(): void {
    const manager = this.manager;
    if (!manager) return;
    const preset = this.qualityLock ?? this.autoQuality.preset();
    const wanted = this.lockDistance || qualityConfig(preset).viewDistance;
    if (manager.radius !== wanted) setStreamRadius(manager, wanted);
  }

  private updatePerfOverlay(): void {
    const context = this.overlayContext;
    if (!this.debugOverlay || !context) return;
    const info = this.renderer.info;
    const data: PerfOverlayData = {
      averageMs: this.autoQuality.average(),
      low1PercentMs: this.autoQuality.low1Percent(),
      drawCalls: info.drawCalls,
      triangles: info.triangles,
      chunks: info.chunksVisible,
      loaded: this.manager?.stats.loaded ?? 0,
      preset: this.autoQuality.preset(),
      frames: this.autoQuality.history(),
    };
    drawPerfOverlay(context, data, 1);
  }

  protected updateHud(force = false): void {
    if (!this.hud || !this.player) return;
    // Hang the board text once the village is known.
    this.syncBoardLabel();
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
    this.hud.setWeather(weather.label());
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
    this.updatePerfOverlay();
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
