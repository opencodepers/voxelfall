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
            <li><strong>Art</strong>Block textures come from the Pixel Perfection Fidelity pack, with a code-drawn "Handcrafted" atlas as the alternative.</li>
            <li><strong>Texture pack</strong>Pixel Perfection Fidelity by XSSheep, licensed CC BY 4.0. Licence: https://creativecommons.org/licenses/by/4.0/ · Source: https://modrinth.com/resourcepack/pixel-perfection-fidelity</li>
            <li><strong>Engine</strong>TypeScript, Vite, Three.js on WebGL2. Chunk work runs in workers.</li>
            <li><strong>Sound</strong>None yet. Audio is not part of phase one.</li>
          </ul>
          <p class="vf-setting__hint">VOXELFALL is an original work. Block names, the interface and the Handcrafted atlas are made for this project. No Minecraft or Mojang files are used.</p>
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
