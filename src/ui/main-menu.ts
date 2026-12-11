import { icon } from './icons';

export interface MainMenuHandlers {
  onPlay(seed: string, name: string): void;
  onContinue?(): void;
  onSettings(): void;
}

export class MainMenuView {
  readonly element: HTMLDivElement;

  constructor(handlers: MainMenuHandlers) {
    const element = document.createElement('div');
    element.className = 'vf-screen vf-menu';
    element.setAttribute('role', 'main');
    element.innerHTML = `
      <div class="vf-menu__scenery" aria-hidden="true">
        <span class="vf-voxel vf-voxel--a"></span>
        <span class="vf-voxel vf-voxel--b"></span>
        <span class="vf-voxel vf-voxel--c"></span>
        <span class="vf-voxel vf-voxel--d"></span>
      </div>
      <div class="vf-menu__content">
        <p class="vf-eyebrow"><span class="vf-eyebrow__dot"></span>Voxel sandbox · Phase five</p>
        <h1 class="vf-title">Voxel<span class="vf-title__accent">fall</span></h1>
        <p class="vf-lede">Walk a valley of painted cubes. Climb snow peaks, follow a turquoise river into a cherry wood, and watch the sun set behind the ridge.</p>
        <label class="vf-field">
          <span class="vf-field__label">World name</span>
          <input class="vf-input" data-name type="text" value="My valley" maxlength="24" autocomplete="off" spellcheck="false" aria-label="World name" />
        </label>
        <label class="vf-field">
          <span class="vf-field__label">World seed</span>
          <input class="vf-input" data-seed type="text" value="36657" inputmode="numeric" autocomplete="off" spellcheck="false" aria-label="World seed" />
        </label>
        <div class="vf-menu__actions">
          <button class="vf-button vf-button--primary" type="button" data-action="continue" hidden>
            <span>Continue</span>${icon('play')}
          </button>
          <button class="vf-button" type="button" data-action="play">
            <span>New world</span>${icon('play')}
          </button>
          <button class="vf-button" type="button" data-action="settings">
            <span>Settings</span>${icon('settings')}
          </button>
        </div>
        <p class="vf-note" data-status>${icon('cube')}Block textures: Pixel Perfection Fidelity by XSSheep, CC BY 4.0.</p>
      </div>
      <aside class="vf-card vf-menu__notes" aria-label="Controls">
        <p class="vf-label">Controls</p>
        <dl class="vf-notes">
          <dt>WASD</dt><dd>Walk. Shift sprint, Ctrl sneak.</dd>
          <dt>Space</dt><dd>Jump. Double-tap to fly.</dd>
          <dt>Mouse</dt><dd>Look, mine and place.</dd>
          <dt>E</dt><dd>Inventory and hotbar.</dd>
          <dt>Esc</dt><dd>Pause and save.</dd>
          <dt>M</dt><dd>Mute sound. O settings.</dd>
        </dl>
      </aside>
      <footer class="vf-menu__footer">VOXELFALL v0.5 · three.js / WebGL2 · textures by XSSheep (Pixel Perfection Fidelity, CC BY 4.0)</footer>
    `;

    const seedInput = element.querySelector<HTMLInputElement>('[data-seed]');
    const nameInput = element.querySelector<HTMLInputElement>('[data-name]');
    element.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((button) => {
      button.addEventListener('click', () => {
        if (button.dataset['action'] === 'play') {
          handlers.onPlay(seedInput?.value ?? '482017', nameInput?.value ?? 'My valley');
        } else if (button.dataset['action'] === 'continue') handlers.onContinue?.();
        else if (button.dataset['action'] === 'settings') handlers.onSettings();
      });
    });

    this.element = element;
  }

  setContinueAvailable(available: boolean): void {
    const button = this.element.querySelector<HTMLButtonElement>('[data-action="continue"]');
    if (button) button.hidden = !available;
  }

  setStatus(message: string): void {
    const status = this.element.querySelector<HTMLElement>('[data-status]');
    if (status) status.textContent = message;
  }

  dispose(): void {
    this.element.remove();
  }
}
