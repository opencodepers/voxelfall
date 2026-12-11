/**
 * Pause menu: shown over the frozen world on Escape.
 */

import { icon } from './icons';

export interface PauseMenuOptions {
  name: string;
  bytes: number | null;
  version: number;
  onResume(): void;
  onSettings(): void;
  onSave(): void;
  onTitle(): void;
}

function sizeLabel(bytes: number | null): string {
  if (bytes === null) return 'no save yet';
  return bytes >= 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${bytes} B`;
}

export class PauseMenu {
  readonly element: HTMLDivElement;

  constructor(options: PauseMenuOptions) {
    const element = document.createElement('div');
    element.className = 'vf-overlay';
    element.innerHTML = `
      <div class="vf-panel" role="dialog" aria-modal="true" aria-labelledby="vf-pause-title">
        <div class="vf-panel__head">
          <h2 class="vf-panel__title" id="vf-pause-title">Paused</h2>
        </div>
        <div class="vf-panel__body">
          <p class="vf-setting__hint">World: ${options.name} · save ${sizeLabel(options.bytes)} · version ${options.version || '—'}</p>
          <div class="vf-menu__actions">
            <button class="vf-button vf-button--primary" type="button" data-action="resume"><span>Resume</span>${icon('play')}</button>
            <button class="vf-button" type="button" data-action="settings"><span>Settings</span>${icon('settings')}</button>
            <button class="vf-button" type="button" data-action="save"><span>Save world</span>${icon('cube')}</button>
            <button class="vf-button" type="button" data-action="title"><span>Back to title</span></button>
          </div>
          <p class="vf-setting__hint" data-status>Autosaves every 60 seconds.</p>
        </div>
      </div>
    `;
    element.querySelector('[data-action="resume"]')?.addEventListener('click', () => options.onResume());
    element.querySelector('[data-action="settings"]')?.addEventListener('click', () => options.onSettings());
    element.querySelector('[data-action="save"]')?.addEventListener('click', () => options.onSave());
    element.querySelector('[data-action="title"]')?.addEventListener('click', () => options.onTitle());
    this.element = element;
  }

  setStatus(message: string): void {
    const status = this.element.querySelector<HTMLElement>('[data-status]');
    if (status) status.textContent = message;
  }

  dispose(): void {
    this.element.remove();
  }
}
