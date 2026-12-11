/**
 * App settings layer: texture pack and the settings panel.
 */

import { loadPackAtlas } from '../art/pack-atlas';
import {
  Events,
  type AntialiasMode,
  type QualityPreset,
  type ShaderPackId,
} from '../contracts';
import { DEFAULT_SETTINGS } from '../game/state';
import {
  DEFAULT_TEXTURE_PACK,
  TEXTURE_PACK_OPTIONS,
  saveTexturePackPreference,
  texturePackLabel,
  type TexturePackId,
} from '../game/texture-pack';
import { QUALITY_OPTIONS, qualityConfig } from '../render/quality';
import { SHADER_PACKS } from '../render/shader-packs';
import { audio } from '../audio/audio';
import { SettingsPanel } from '../ui/settings-panel';
import type { BuiltAtlas } from '../art/atlas';
import { AppInventory } from './app-inventory';

export abstract class AppSettings extends AppInventory {
  /** Pack atlas, built once and reused. Null when the sheet is missing. */
  protected async packAtlasForDisplay(): Promise<BuiltAtlas | null> {
    if (!this.packAtlas) this.packAtlas = await loadPackAtlas(this.handcraftedAtlas);
    return this.packAtlas;
  }

  /** Switch block art live. Every atlas shares the layout, so no remesh. */
  protected async applyTexturePack(id: TexturePackId, persist = true): Promise<void> {
    const pack = id === 'pack' ? await this.packAtlasForDisplay() : null;
    const next = pack ?? this.handcraftedAtlas;
    this.texturePack = pack ? 'pack' : 'handcrafted';
    this.atlas = next;
    this.renderer.setAtlas(next);
    if (persist) saveTexturePackPreference(this.texturePack);
    this.syncHotbar();
    this.hud?.showNotice(`Texture pack: ${texturePackLabel(this.texturePack)}`);
  }

  protected openSettings(): void {
    if (this.overlay) return;
    this.settingsFromPlay = this.sceneReady;
    this.keys.clear();
    this.mining = false;
    this.touchMining = false;
    this.placeQueued = false;
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.setMode('settings');

    let panel: SettingsPanel | null = null;
    panel = new SettingsPanel({
      quality: this.renderer.quality,
      shaderPack: this.renderer.shaderPack,
      antialias: this.state.settings.antialias ?? 'fxaa',
      ssao: this.state.settings.ssao ?? false,
      sensitivity: this.state.settings.sensitivity,
      fov: this.state.settings.fov,
      renderDistance: this.state.settings.renderDistance,
      touchControls: this.touchPreference() ?? false,
      masterVolume: this.state.settings.masterVolume ?? 0.8,
      musicVolume: this.state.settings.musicVolume ?? 0.55,
      sfxVolume: this.state.settings.sfxVolume ?? 0.85,
      qualityOptions: QUALITY_OPTIONS.map((option) => ({
        id: option.key,
        label: option.label,
        hint: option.hint,
      })),
      packOptions: SHADER_PACKS.map((pack) => ({
        id: pack.id,
        label: pack.label,
        hint: pack.hint,
      })),
      texturePack: this.texturePack,
      textureOptions: TEXTURE_PACK_OPTIONS.map((option) => ({
        id: option.id,
        label: option.label,
        hint: option.hint,
      })),
      onTexturePack: (id: TexturePackId) => {
        void this.applyTexturePack(id);
      },
      onQuality: (preset: QualityPreset) => {
        this.renderer.setQualityPreset(preset);
        const config = qualityConfig(preset);
        this.state.settings.quality = preset;
        this.state.settings.renderDistance = config.viewDistance;
        this.state.settings.ssao = config.ssao;
        this.renderer.setSSAO(config.ssao);
        panel?.setSSAO(config.ssao);
        this.manager?.setRenderDistance(config.viewDistance);
        this.hud?.showNotice(`Quality: ${config.label}`);
        this.persistSettings();
        this.events.emit(Events.QualityChanged, { preset });
      },
      onShaderPack: (pack: ShaderPackId) => {
        this.renderer.setShaderPack(pack);
        this.state.settings.shaderPack = pack;
        const name = SHADER_PACKS.find((entry) => entry.id === pack)?.label ?? 'Shader pack';
        this.hud?.showNotice(`Look: ${name}`);
        this.persistSettings();
        this.events.emit(Events.ShaderPackChanged, { pack });
      },
      onAntialias: (mode: AntialiasMode) => {
        this.state.settings.antialias = mode;
        this.renderer.setAntialias(mode);
        this.hud?.showNotice(`Antialias: ${mode.toUpperCase()}`);
        this.persistSettings();
      },
      onSSAO: (enabled: boolean) => {
        this.state.settings.ssao = enabled;
        this.renderer.setSSAO(enabled);
        this.hud?.showNotice(`SSAO ${enabled ? 'on' : 'off'}`);
        this.persistSettings();
      },
      onSensitivity: (value: number) => {
        this.state.settings.sensitivity = value;
        this.persistSettings();
      },
      onFov: (value: number) => {
        this.state.settings.fov = value;
        this.player?.setFov(value);
        this.persistSettings();
      },
      onRenderDistance: (value: number) => {
        this.state.settings.renderDistance = value;
        this.manager?.setRenderDistance(value);
        this.persistSettings();
      },
      onTouch: (enabled: boolean) => {
        this.setTouchPreference(enabled);
        this.inputMode = enabled ? 'touch' : 'keyboard';
        this.state.settings.inputMode = this.inputMode;
        if (enabled && !this.touch) this.createTouchControls();
        else this.syncTouchVisible();
        this.persistSettings();
      },
      onVolumes: (master: number, music: number, sfx: number) => {
        this.state.settings.masterVolume = master;
        this.state.settings.musicVolume = music;
        this.state.settings.sfxVolume = sfx;
        audio.setVolumes(master, music, sfx);
        this.persistSettings();
      },
      onReset: () => {
        this.state.settings = { ...DEFAULT_SETTINGS };
        this.renderer.setQualityPreset(DEFAULT_SETTINGS.quality);
        this.renderer.setShaderPack(DEFAULT_SETTINGS.shaderPack);
        this.renderer.setAntialias(DEFAULT_SETTINGS.antialias ?? 'fxaa');
        this.renderer.setSSAO(DEFAULT_SETTINGS.ssao ?? false);
        this.manager?.setRenderDistance(DEFAULT_SETTINGS.renderDistance);
        this.player?.setFov(DEFAULT_SETTINGS.fov);
        audio.setVolumes(
          DEFAULT_SETTINGS.masterVolume ?? 0.8,
          DEFAULT_SETTINGS.musicVolume ?? 0.55,
          DEFAULT_SETTINGS.sfxVolume ?? 0.85,
        );
        audio.setMuted(false);
        this.texturePack = DEFAULT_TEXTURE_PACK;
        void this.applyTexturePack(DEFAULT_TEXTURE_PACK);
        this.persistSettings();
        this.hud?.showNotice('Settings reset');
      },
      onQuit: this.settingsFromPlay
        ? () => {
            this.settingsStatsStop?.();
            this.settingsStatsStop = null;
            void this.saveNow();
            this.returnToMenu();
          }
        : undefined,
      onClose: () => {
        this.settingsStatsStop?.();
        this.settingsStatsStop = null;
        this.clearOverlay();
        if (this.settingsFromPlay) {
          this.setMode('playing');
          this.syncTouchVisible();
          this.requestLock();
        } else {
          this.setMode('menu');
        }
      },
    });
    this.overlay = panel;
    this.uiRoot.append(panel.element);
    const statsTimer = window.setInterval(() => {
      panel?.setStats(this.state.stats.frameMs, this.manager?.stats.rendered ?? 0, this.state.stats.chunksVisible);
    }, 500);
    this.settingsStatsStop = () => window.clearInterval(statsTimer);
  }
}
