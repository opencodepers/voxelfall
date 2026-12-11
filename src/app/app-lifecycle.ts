/**
 * App lifecycle layer: start, dispose and pointer lock.
 */

import {
  Events,
  type QualityPreset,
} from '../contracts';
import { audio } from '../audio/audio';
import { loadSettings } from '../game/save';
import { readTexturePackPreference } from '../game/texture-pack';
import { detectQualityPreset, qualityConfig } from '../render/quality';
import { detectInputMode } from '../input/gamepad';
import { AppScreens } from './app-screens';

export abstract class AppLifecycle extends AppScreens {
  async start(): Promise<void> {
    if (this.started) throw new Error('VOXELFALL app is already started.');
    this.started = true;

    const persisted = loadSettings();
    if (persisted) this.state.settings = { ...this.state.settings, ...persisted };

    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;

    const detected: QualityPreset = persisted?.quality ?? detectQualityPreset();
    this.state.settings.quality = detected;
    this.state.settings.renderDistance ??= qualityConfig(detected).viewDistance;
    this.state.settings.ssao ??= qualityConfig(detected).ssao;
    this.state.settings.antialias ??= 'fxaa';
    this.state.settings.masterVolume ??= 0.8;
    this.state.settings.musicVolume ??= 0.55;
    this.state.settings.sfxVolume ??= 0.85;
    this.state.settings.masterMuted ??= false;
    const touchPref = this.touchPreference() ?? detectInputMode() === 'touch';
    this.setTouchPreference(touchPref);
    this.inputMode = touchPref ? 'touch' : (this.state.settings.inputMode ?? detectInputMode());
    this.state.settings.inputMode = this.inputMode;

    // Block art: the pack is the default look, the handcrafted atlas a fallback.
    this.texturePack = readTexturePackPreference();
    await this.applyTexturePack(this.texturePack, false);

    await this.renderer.init(this.canvas, {
      quality: detected,
      shaderPack: this.state.settings.shaderPack,
      pixelRatio: window.devicePixelRatio,
      antialias: false,
    });
    this.renderer.setAntialias(this.state.settings.antialias ?? 'fxaa');
    this.renderer.setSSAO(this.state.settings.ssao ?? false);
    this.renderer.resize(width, height, window.devicePixelRatio);
    this.renderer.setBlockSelection(null);
    audio.setVolumes(
      this.state.settings.masterVolume ?? 0.8,
      this.state.settings.musicVolume ?? 0.55,
      this.state.settings.sfxVolume ?? 0.85,
    );
    audio.setMuted(this.state.settings.masterMuted ?? false);

    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('beforeunload', this.onBeforeUnload);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    this.canvas.addEventListener('click', this.onCanvasClick);

    this.showMenu();
    void this.prepareMenuWorld();
    this.events.emit(Events.AppReady, { at: performance.now() });

    this.lastFrame = performance.now();
    this.frameHandle = requestAnimationFrame(this.stepFrame);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frameHandle);
    window.clearTimeout(this.saveHandle);
    void this.saveNow();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('beforeunload', this.onBeforeUnload);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    window.removeEventListener('mousedown', this.onMouseDown);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.canvas.removeEventListener('click', this.onCanvasClick);

    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.menuManager?.dispose();
    this.menuManager = null;
    this.manager?.dispose();
    this.manager = null;
    this.touch?.dispose();
    this.touch = null;
    this.gamepad.dispose();
    this.menu?.dispose();
    this.loadingView?.dispose();
    this.hud?.dispose();
    this.inventory?.dispose();
    this.overlay?.dispose();
    this.pool.dispose();
    this.renderer.dispose();
    audio.stopAmbient();
    this.events.clear();
  }

  protected requestLock(): void {
    if (document.pointerLockElement === this.canvas) return;
    try {
      this.canvas.requestPointerLock();
    } catch {
      // A later click on the world retries; playing still works without look.
    }
  }

  protected inputHint(): string {
    if (this.inputMode === 'touch') return 'Left stick moves · drag the right side to look';
    if (this.inputMode === 'gamepad') return 'Left stick moves · right stick looks · RT mines';
    return this.locked ? 'Double-tap Space to fly · T cycles hotbar' : 'Click the world to look around';
  }
}
