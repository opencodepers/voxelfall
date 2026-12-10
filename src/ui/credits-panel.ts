import { icon } from './icons';

export class CreditsPanel {
  readonly element: HTMLDivElement;

  constructor(onClose: () => void) {
    const element = document.createElement('div');
    element.className = 'vf-overlay';
    element.innerHTML = `
      <div class="vf-panel" role="dialog" aria-modal="true" aria-labelledby="vf-credits-title">
        <div class="vf-panel__head">
          <h2 class="vf-panel__title" id="vf-credits-title">Credits</h2>
          <button class="vf-icon-button" type="button" data-close aria-label="Close credits">${icon('close')}</button>
        </div>
        <div class="vf-panel__body">
          <ul class="vf-credits-list">
            <li><strong>Design and code</strong>VOXELFALL team, built in this workspace.</li>
            <li><strong>Art</strong>Every texture is painted by code from a 48-colour palette. No image assets.</li>
            <li><strong>Engine</strong>TypeScript, Vite, Three.js on WebGL2. Chunk work runs in workers.</li>
            <li><strong>Sound</strong>None yet. Audio is not part of phase one.</li>
          </ul>
          <p class="vf-setting__hint">VOXELFALL is an original work. All block names, textures, icons and interface are made for this project.</p>
        </div>
        <div class="vf-panel__foot">Phase one foundation · v0.1</div>
      </div>
    `;

    element.querySelector<HTMLButtonElement>('[data-close]')?.addEventListener('click', onClose);
    this.element = element;
  }

  dispose(): void {
    this.element.remove();
  }
}
