import type { AntialiasMode, QualityPreset, ShaderPackId } from '../contracts';
import type { TexturePackId } from '../game/texture-pack';
import { icon } from './icons';

export interface ChoiceOption<T extends string> {
  id: T;
  label: string;
  hint?: string;
}

export interface SettingsPanelOptions {
  quality: QualityPreset;
  shaderPack: ShaderPackId;
  texturePack: TexturePackId;
  antialias: AntialiasMode;
  ssao: boolean;
  sensitivity: number;
  fov: number;
  renderDistance: number;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  qualityOptions: readonly ChoiceOption<QualityPreset>[];
  packOptions: readonly ChoiceOption<ShaderPackId>[];
  textureOptions: readonly ChoiceOption<TexturePackId>[];
  onQuality(preset: QualityPreset): void;
  onShaderPack(pack: ShaderPackId): void;
  onTexturePack(pack: TexturePackId): void;
  onAntialias(mode: AntialiasMode): void;
  onSSAO(enabled: boolean): void;
  onSensitivity(value: number): void;
  onFov(value: number): void;
  onRenderDistance(value: number): void;
  onVolumes(master: number, music: number, sfx: number): void;
  onReset(): void;
  onQuit?(): void;
  onClose(): void;
}

function markActive(
  buttons: readonly HTMLButtonElement[],
  attribute: string,
  active: string,
): void {
  for (const button of buttons) {
    button.classList.toggle('is-active', button.dataset[attribute] === active);
  }
}

export class SettingsPanel {
  readonly element: HTMLDivElement;
  private readonly ssaoButtons: HTMLButtonElement[];

  constructor(options: SettingsPanelOptions) {
    const element = document.createElement('div');
    element.className = 'vf-overlay';
    element.innerHTML = `
      <div class="vf-panel" role="dialog" aria-modal="true" aria-labelledby="vf-settings-title">
        <div class="vf-panel__head">
          <h2 class="vf-panel__title" id="vf-settings-title">Graphics</h2>
          <button class="vf-icon-button" type="button" data-close aria-label="Close settings">${icon('close')}</button>
        </div>
        <div class="vf-panel__body">
          <div class="vf-setting">
            <span>
              <span class="vf-setting__label">Quality</span>
              <span class="vf-setting__hint">Scale, shadows, view distance and post</span>
            </span>
            <div class="vf-segmented" role="group" aria-label="Quality">
              ${options.qualityOptions
                .map(
                  (choice) =>
                    `<button class="vf-segmented__option" type="button" data-quality="${choice.id}" title="${choice.hint ?? ''}">${choice.label}</button>`,
                )
                .join('')}
            </div>
          </div>
          <div class="vf-setting">
            <span>
              <span class="vf-setting__label">Texture pack</span>
              <span class="vf-setting__hint">Block art. Pixel Perfection is the default.</span>
            </span>
            <div class="vf-segmented" role="group" aria-label="Texture pack">
              ${options.textureOptions
                .map(
                  (choice) =>
                    `<button class="vf-segmented__option" type="button" data-texture="${choice.id}" title="${choice.hint ?? ''}">${choice.label}</button>`,
                )
                .join('')}
            </div>
          </div>
          <div class="vf-setting">
            <span>
              <span class="vf-setting__label">Shader pack</span>
              <span class="vf-setting__hint">World, sky and water look</span>
            </span>
            <div class="vf-segmented" role="group" aria-label="Shader pack">
              ${options.packOptions
                .map(
                  (choice) =>
                    `<button class="vf-segmented__option" type="button" data-pack="${choice.id}" title="${choice.hint ?? ''}">${choice.label}</button>`,
                )
                .join('')}
            </div>
          </div>
          <div class="vf-setting">
            <span>
              <span class="vf-setting__label">Antialias</span>
              <span class="vf-setting__hint">FXAA is the default final pass</span>
            </span>
            <div class="vf-segmented" role="group" aria-label="Antialias">
              <button class="vf-segmented__option" type="button" data-antialias="fxaa">FXAA</button>
              <button class="vf-segmented__option" type="button" data-antialias="taa">TAA</button>
            </div>
          </div>
          <div class="vf-setting">
            <span>
              <span class="vf-setting__label">SSAO</span>
              <span class="vf-setting__hint">Contact shadow in corners</span>
            </span>
            <div class="vf-segmented" role="group" aria-label="SSAO">
              <button class="vf-segmented__option" type="button" data-ssao="off">Off</button>
              <button class="vf-segmented__option" type="button" data-ssao="on">On</button>
            </div>
          </div>
          <div class="vf-setting">
            <span><span class="vf-setting__label">Sensitivity</span><span class="vf-setting__hint">Mouse and stick look speed</span></span>
            <input class="vf-range" type="range" min="0.3" max="2.5" step="0.05" value="${options.sensitivity}" data-range="sensitivity" aria-label="Sensitivity" />
          </div>
          <div class="vf-setting">
            <span><span class="vf-setting__label">Field of view</span><span class="vf-setting__hint">50 to 100 degrees</span></span>
            <input class="vf-range" type="range" min="50" max="100" step="1" value="${options.fov}" data-range="fov" aria-label="Field of view" />
          </div>
          <div class="vf-setting">
            <span><span class="vf-setting__label">Render distance</span><span class="vf-setting__hint">2 to 8 chunks</span></span>
            <input class="vf-range" type="range" min="2" max="8" step="1" value="${options.renderDistance}" data-range="distance" aria-label="Render distance" />
          </div>
          <div class="vf-setting">
            <span><span class="vf-setting__label">Master volume</span><span class="vf-setting__hint">All audio</span></span>
            <input class="vf-range" type="range" min="0" max="1" step="0.05" value="${options.masterVolume}" data-range="master" aria-label="Master volume" />
          </div>
          <div class="vf-setting">
            <span><span class="vf-setting__label">Music volume</span><span class="vf-setting__hint">Wind, water, birds and crickets</span></span>
            <input class="vf-range" type="range" min="0" max="1" step="0.05" value="${options.musicVolume}" data-range="music" aria-label="Music volume" />
          </div>
          <div class="vf-setting">
            <span><span class="vf-setting__label">SFX volume</span><span class="vf-setting__hint">Steps, mining, blocks and UI</span></span>
            <input class="vf-range" type="range" min="0" max="1" step="0.05" value="${options.sfxVolume}" data-range="sfx" aria-label="SFX volume" />
          </div>
          <p class="vf-setting__hint">Changes apply immediately and persist between sessions.</p>
        </div>
        <div class="vf-panel__foot">
          <button class="vf-button" type="button" data-reset style="min-height:34px;padding:6px 10px;width:auto">Reset settings</button>
          ${options.onQuit ? '<button class="vf-button" type="button" data-quit style="min-height:34px;padding:6px 10px;width:auto">Save &amp; menu</button>' : ''}
          <span>Esc or O closes.</span>
        </div>
      </div>
    `;

    const qualityButtons = [...element.querySelectorAll<HTMLButtonElement>('[data-quality]')];
    const packButtons = [...element.querySelectorAll<HTMLButtonElement>('[data-pack]')];
    const textureButtons = [...element.querySelectorAll<HTMLButtonElement>('[data-texture]')];
    const antialiasButtons = [...element.querySelectorAll<HTMLButtonElement>('[data-antialias]')];
    const ssaoButtons = [...element.querySelectorAll<HTMLButtonElement>('[data-ssao]')];
    this.ssaoButtons = ssaoButtons;

    qualityButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const value = button.dataset['quality'] ?? '';
        if (!options.qualityOptions.some((choice) => choice.id === value)) return;
        markActive(qualityButtons, 'quality', value);
        options.onQuality(value as QualityPreset);
      });
    });

    packButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const value = button.dataset['pack'] ?? '';
        if (!options.packOptions.some((choice) => choice.id === value)) return;
        markActive(packButtons, 'pack', value);
        options.onShaderPack(value as ShaderPackId);
      });
    });

    textureButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const value = button.dataset['texture'] ?? '';
        if (!options.textureOptions.some((choice) => choice.id === value)) return;
        markActive(textureButtons, 'texture', value);
        options.onTexturePack(value as TexturePackId);
      });
    });

    antialiasButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const value = button.dataset['antialias'] ?? '';
        if (value !== 'fxaa' && value !== 'taa') return;
        markActive(antialiasButtons, 'antialias', value);
        options.onAntialias(value);
      });
    });

    ssaoButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const value = button.dataset['ssao'] ?? '';
        if (value !== 'on' && value !== 'off') return;
        markActive(ssaoButtons, 'ssao', value);
        options.onSSAO(value === 'on');
      });
    });

    const ranges = [...element.querySelectorAll<HTMLInputElement>('[data-range]')];
    const readVolumes = (): [number, number, number] => {
      const master = Number(element.querySelector<HTMLInputElement>('[data-range="master"]')?.value ?? options.masterVolume);
      const music = Number(element.querySelector<HTMLInputElement>('[data-range="music"]')?.value ?? options.musicVolume);
      const sfx = Number(element.querySelector<HTMLInputElement>('[data-range="sfx"]')?.value ?? options.sfxVolume);
      return [master, music, sfx];
    };
    for (const range of ranges) {
      range.addEventListener('input', () => {
        const value = Number(range.value);
        const key = range.dataset['range'];
        if (key === 'sensitivity') options.onSensitivity(value);
        else if (key === 'fov') options.onFov(value);
        else if (key === 'distance') options.onRenderDistance(value);
        else if (key === 'master' || key === 'music' || key === 'sfx') {
          const [master, music, sfx] = readVolumes();
          options.onVolumes(master, music, sfx);
        }
      });
    }

    element.querySelector<HTMLButtonElement>('[data-close]')?.addEventListener('click', () => {
      options.onClose();
    });
    element.querySelector<HTMLButtonElement>('[data-reset]')?.addEventListener('click', () => {
      options.onReset();
      options.onClose();
    });
    element.querySelector<HTMLButtonElement>('[data-quit]')?.addEventListener('click', () => {
      options.onQuit?.();
    });

    this.element = element;
    markActive(qualityButtons, 'quality', options.quality);
    markActive(packButtons, 'pack', options.shaderPack);
    markActive(textureButtons, 'texture', options.texturePack);
    markActive(antialiasButtons, 'antialias', options.antialias);
    markActive(ssaoButtons, 'ssao', options.ssao ? 'on' : 'off');
  }

  setSSAO(enabled: boolean): void {
    markActive(this.ssaoButtons, 'ssao', enabled ? 'on' : 'off');
  }

  dispose(): void {
    this.element.remove();
  }
}
