/**
 * Touch controls for phones and tablets.
 *
 * The module owns only its DOM overlay and pointer state. The app supplies
 * callbacks and decides when the overlay is visible. Styling uses the shared
 * --vf-* tokens and is injected once, so no CSS file edit is needed.
 */

export interface TouchControlsOptions {
  onMove(x: number, y: number): void;
  onLook(dx: number, dy: number): void;
  onJump(): void;
  onMine(down: boolean): void;
  onPlace(): void;
  onInventory(): void;
  onSettings(): void;
  /** Optional mount point. Defaults to document.body. */
  root?: HTMLElement;
}

export interface TouchStickState {
  pointerId: number | null;
  x: number;
  y: number;
}

const STYLE_ID = 'vf-touch-controls-style';

export const TOUCH_CONTROLS_STYLES = `
.vf-touch {
  position: fixed;
  inset: 0;
  z-index: 8;
  pointer-events: none;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  font-family: var(--vf-font-text);
}
.vf-touch[hidden] { display: none !important; }
.vf-touch__stick,
.vf-touch__look,
.vf-touch__button {
  pointer-events: auto;
  touch-action: none;
}
.vf-touch__stick {
  position: absolute;
  left: max(18px, env(safe-area-inset-left));
  bottom: max(22px, env(safe-area-inset-bottom));
  width: 132px;
  height: 132px;
  border: 1px solid var(--vf-color-line);
  border-radius: 50%;
  background: color-mix(in srgb, var(--vf-color-void) 42%, transparent);
  box-shadow: inset 0 0 0 8px color-mix(in srgb, var(--vf-color-slate) 28%, transparent);
}
.vf-touch__stick::before,
.vf-touch__stick::after {
  content: '';
  position: absolute;
  background: color-mix(in srgb, var(--vf-color-mist) 26%, transparent);
}
.vf-touch__stick::before {
  left: 50%;
  top: 18%;
  width: 1px;
  height: 64%;
}
.vf-touch__stick::after {
  top: 50%;
  left: 18%;
  height: 1px;
  width: 64%;
}
.vf-touch__knob {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 54px;
  height: 54px;
  margin: -27px 0 0 -27px;
  border: 1px solid var(--vf-color-accent);
  border-radius: 50%;
  background: color-mix(in srgb, var(--vf-color-accent) 28%, var(--vf-color-ink));
  box-shadow: 0 4px 14px color-mix(in srgb, var(--vf-color-void) 55%, transparent);
  will-change: transform;
}
.vf-touch__look {
  position: absolute;
  right: max(14px, env(safe-area-inset-right));
  top: 16%;
  width: min(46vw, 250px);
  height: 46%;
  border: 1px dashed color-mix(in srgb, var(--vf-color-line) 70%, transparent);
  border-radius: var(--vf-radius);
  background: color-mix(in srgb, var(--vf-color-void) 18%, transparent);
}
.vf-touch__look::after {
  content: 'LOOK';
  position: absolute;
  right: 10px;
  top: 8px;
  font-size: 9px;
  letter-spacing: 0.18em;
  color: color-mix(in srgb, var(--vf-color-mist) 55%, transparent);
}
.vf-touch__actions {
  position: absolute;
  right: max(14px, env(safe-area-inset-right));
  bottom: max(18px, env(safe-area-inset-bottom));
  display: grid;
  grid-template-columns: repeat(3, 54px);
  grid-template-rows: repeat(2, 54px);
  gap: 8px;
}
.vf-touch__button {
  display: grid;
  place-items: center;
  min-width: 54px;
  min-height: 54px;
  padding: 4px;
  border: 1px solid var(--vf-color-line);
  border-radius: var(--vf-radius);
  background: color-mix(in srgb, var(--vf-color-void) 58%, transparent);
  color: var(--vf-color-chalk);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.vf-touch__button:active,
.vf-touch__button.is-down {
  border-color: var(--vf-color-accent);
  background: color-mix(in srgb, var(--vf-color-accent) 32%, var(--vf-color-ink));
  color: var(--vf-color-paper);
}
.vf-touch__button--jump { grid-column: 2; grid-row: 1; }
.vf-touch__button--mine { grid-column: 3; grid-row: 1; }
.vf-touch__button--place { grid-column: 3; grid-row: 2; }
.vf-touch__button--inventory { grid-column: 1; grid-row: 2; }
.vf-touch__button--settings { grid-column: 2; grid-row: 2; }
.vf-touch__hint {
  position: absolute;
  left: 50%;
  bottom: max(8px, env(safe-area-inset-bottom));
  transform: translateX(-50%);
  font-size: 9px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: color-mix(in srgb, var(--vf-color-mist) 50%, transparent);
  white-space: nowrap;
}
@media (max-width: 520px) {
  .vf-touch__stick { width: 112px; height: 112px; }
  .vf-touch__knob { width: 46px; height: 46px; margin: -23px 0 0 -23px; }
  .vf-touch__actions { grid-template-columns: repeat(3, 46px); grid-template-rows: repeat(2, 46px); gap: 6px; }
  .vf-touch__button { min-width: 46px; min-height: 46px; font-size: 9px; }
  .vf-touch__look { width: 44vw; height: 38%; top: 12%; }
}
`;

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = TOUCH_CONTROLS_STYLES;
  document.head.append(style);
}

export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return navigator.maxTouchPoints > 0 || 'ontouchstart' in window;
}

export class TouchControls {
  readonly element: HTMLDivElement;
  private readonly options: TouchControlsOptions;
  private readonly knob: HTMLDivElement;
  private readonly lookPad: HTMLDivElement;
  private readonly moveState: TouchStickState = { pointerId: null, x: 0, y: 0 };
  private lookPointer: number | null = null;
  private lookX = 0;
  private lookY = 0;
  private readonly buttons: HTMLButtonElement[] = [];
  private disposed = false;

  constructor(options: TouchControlsOptions) {
    this.options = options;
    ensureStyles();

    const element = document.createElement('div');
    element.className = 'vf-touch';
    element.setAttribute('aria-label', 'Touch controls');
    element.innerHTML = `
      <div class="vf-touch__stick" data-stick role="group" aria-label="Move">
        <div class="vf-touch__knob" data-knob></div>
      </div>
      <div class="vf-touch__look" data-look role="group" aria-label="Look"></div>
      <div class="vf-touch__actions">
        <button class="vf-touch__button vf-touch__button--jump" type="button" data-action="jump">Jump</button>
        <button class="vf-touch__button vf-touch__button--mine" type="button" data-action="mine">Mine</button>
        <button class="vf-touch__button vf-touch__button--place" type="button" data-action="place">Place</button>
        <button class="vf-touch__button vf-touch__button--inventory" type="button" data-action="inventory">Bag</button>
        <button class="vf-touch__button vf-touch__button--settings" type="button" data-action="settings">Gear</button>
      </div>
      <p class="vf-touch__hint">Left stick moves · drag the right side to look</p>
    `;

    const stick = element.querySelector<HTMLElement>('[data-stick]');
    const knob = element.querySelector<HTMLDivElement>('[data-knob]');
    const look = element.querySelector<HTMLDivElement>('[data-look]');
    if (!stick || !knob || !look) throw new Error('Touch control markup is incomplete.');

    this.element = element;
    this.knob = knob;
    this.lookPad = look;

    stick.addEventListener('pointerdown', this.onStickDown);
    stick.addEventListener('pointermove', this.onStickMove);
    stick.addEventListener('pointerup', this.onStickUp);
    stick.addEventListener('pointercancel', this.onStickUp);
    look.addEventListener('pointerdown', this.onLookDown);
    look.addEventListener('pointermove', this.onLookMove);
    look.addEventListener('pointerup', this.onLookUp);
    look.addEventListener('pointercancel', this.onLookUp);

    for (const button of element.querySelectorAll<HTMLButtonElement>('[data-action]')) {
      this.buttons.push(button);
      const action = button.dataset['action'];
      if (action === 'mine') {
        button.addEventListener('pointerdown', (event) => {
          event.preventDefault();
          button.classList.add('is-down');
          this.options.onMine(true);
        });
        const release = (): void => {
          button.classList.remove('is-down');
          this.options.onMine(false);
        };
        button.addEventListener('pointerup', release);
        button.addEventListener('pointercancel', release);
        button.addEventListener('pointerleave', release);
        continue;
      }
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        button.classList.add('is-down');
        if (action === 'jump') this.options.onJump();
        else if (action === 'place') this.options.onPlace();
        else if (action === 'inventory') this.options.onInventory();
        else if (action === 'settings') this.options.onSettings();
      });
      const release = (): void => button.classList.remove('is-down');
      button.addEventListener('pointerup', release);
      button.addEventListener('pointercancel', release);
      button.addEventListener('pointerleave', release);
    }

    this.setVisible(isTouchDevice());
    (options.root ?? document.body).append(element);
  }

  setVisible(visible: boolean): void {
    this.element.hidden = !visible;
    if (!visible) this.reset();
  }

  get visible(): boolean {
    return !this.element.hidden;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.reset();
    this.element.remove();
  }

  private readonly onStickDown = (event: PointerEvent): void => {
    if (this.moveState.pointerId !== null) return;
    event.preventDefault();
    this.moveState.pointerId = event.pointerId;
    this.element.querySelector<HTMLElement>('[data-stick]')?.setPointerCapture(event.pointerId);
    this.updateStick(event);
  };

  private readonly onStickMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.moveState.pointerId) return;
    event.preventDefault();
    this.updateStick(event);
  };

  private readonly onStickUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.moveState.pointerId) return;
    event.preventDefault();
    this.moveState.pointerId = null;
    this.moveState.x = 0;
    this.moveState.y = 0;
    this.knob.style.transform = 'translate(0px, 0px)';
    this.options.onMove(0, 0);
  };

  private updateStick(event: PointerEvent): void {
    const rect = this.element.querySelector<HTMLElement>('[data-stick]')?.getBoundingClientRect();
    if (!rect) return;
    const radius = rect.width * 0.34;
    let dx = event.clientX - (rect.left + rect.width / 2);
    let dy = event.clientY - (rect.top + rect.height / 2);
    const length = Math.hypot(dx, dy);
    if (length > radius) {
      dx = (dx / length) * radius;
      dy = (dy / length) * radius;
    }
    this.moveState.x = dx / radius;
    this.moveState.y = dy / radius;
    this.knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    this.options.onMove(this.moveState.x, this.moveState.y);
  }

  private readonly onLookDown = (event: PointerEvent): void => {
    if (this.lookPointer !== null) return;
    event.preventDefault();
    this.lookPointer = event.pointerId;
    this.lookX = event.clientX;
    this.lookY = event.clientY;
    this.lookPad.setPointerCapture(event.pointerId);
  };

  private readonly onLookMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.lookPointer) return;
    event.preventDefault();
    const dx = event.clientX - this.lookX;
    const dy = event.clientY - this.lookY;
    this.lookX = event.clientX;
    this.lookY = event.clientY;
    if (dx !== 0 || dy !== 0) this.options.onLook(dx, dy);
  };

  private readonly onLookUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.lookPointer) return;
    event.preventDefault();
    this.lookPointer = null;
  };

  private reset(): void {
    this.moveState.pointerId = null;
    this.moveState.x = 0;
    this.moveState.y = 0;
    this.lookPointer = null;
    this.knob.style.transform = 'translate(0px, 0px)';
    for (const button of this.buttons) button.classList.remove('is-down');
    this.options.onMove(0, 0);
    this.options.onMine(false);
  }
}
