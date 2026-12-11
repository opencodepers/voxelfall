/**
 * Touch controls: left stick, right look half, action buttons and a hotbar
 * strip. The module owns only its overlay and pointer state.
 */

export interface TouchControlsOptions {
  onMove(x: number, y: number): void;
  onLook(dx: number, dy: number): void;
  onJump(): void;
  onMine(down: boolean): void;
  onPlace(): void;
  onInventory(): void;
  onSettings(): void;
  onHotbar(slot: number): void;
  root?: HTMLElement;
}

const STYLE_ID = 'vf-touch-controls-style';

const STYLES = `
.vf-touch { position: fixed; inset: 0; z-index: 8; pointer-events: none; touch-action: none; user-select: none; font-family: var(--vf-font-text); }
.vf-touch[hidden] { display: none !important; }
.vf-hud--touch .vf-hotbar { display: none; }
.vf-hud--touch .vf-hud__stats { top: 48px; }
.vf-touch__stick, .vf-touch__look, .vf-touch__button, .vf-touch__slot { pointer-events: auto; touch-action: none; }
.vf-touch__stick { position: absolute; left: max(18px, env(safe-area-inset-left)); bottom: max(22px, env(safe-area-inset-bottom)); width: 132px; height: 132px; border: 1px solid var(--vf-color-line); border-radius: 50%; background: color-mix(in srgb, var(--vf-color-void) 42%, transparent); box-shadow: inset 0 0 0 8px color-mix(in srgb, var(--vf-color-slate) 28%, transparent); }
.vf-touch__knob { position: absolute; left: 50%; top: 50%; width: 54px; height: 54px; margin: -27px 0 0 -27px; border: 1px solid var(--vf-color-accent); border-radius: 50%; background: color-mix(in srgb, var(--vf-color-accent) 28%, var(--vf-color-ink)); will-change: transform; }
.vf-touch__look { position: absolute; right: max(14px, env(safe-area-inset-right)); top: 16%; width: min(46vw, 250px); height: 46%; border: 1px dashed color-mix(in srgb, var(--vf-color-line) 70%, transparent); border-radius: var(--vf-radius); background: color-mix(in srgb, var(--vf-color-void) 18%, transparent); }
.vf-touch__look::after { content: 'LOOK'; position: absolute; right: 10px; top: 8px; font-size: 9px; letter-spacing: 0.18em; color: color-mix(in srgb, var(--vf-color-mist) 55%, transparent); }
.vf-touch__actions { position: absolute; right: max(14px, env(safe-area-inset-right)); bottom: max(18px, env(safe-area-inset-bottom)); display: grid; grid-template-columns: repeat(3, 54px); grid-template-rows: repeat(2, 54px); gap: 8px; }
.vf-touch__button { display: grid; place-items: center; min-width: 54px; min-height: 54px; padding: 4px; border: 1px solid var(--vf-color-line); border-radius: var(--vf-radius); background: color-mix(in srgb, var(--vf-color-void) 58%, transparent); color: var(--vf-color-chalk); font-size: 10px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
.vf-touch__button:active, .vf-touch__button.is-down { border-color: var(--vf-color-accent); background: color-mix(in srgb, var(--vf-color-accent) 32%, var(--vf-color-ink)); }
.vf-touch__button--jump { grid-column: 2; grid-row: 1; }
.vf-touch__button--mine { grid-column: 3; grid-row: 1; }
.vf-touch__button--place { grid-column: 3; grid-row: 2; }
.vf-touch__button--inventory { grid-column: 1; grid-row: 2; }
.vf-touch__button--settings { grid-column: 2; grid-row: 2; }
.vf-touch__hotbar { position: absolute; left: 50%; top: max(6px, env(safe-area-inset-top)); transform: translateX(-50%); display: flex; gap: 3px; padding: 3px; border: 1px solid color-mix(in srgb, var(--vf-color-line) 60%, transparent); border-radius: 6px; background: color-mix(in srgb, var(--vf-color-void) 45%, transparent); }
.vf-touch__slot { display: grid; place-items: center; width: 28px; height: 28px; border: 1px solid color-mix(in srgb, var(--vf-color-line) 55%, transparent); background: color-mix(in srgb, var(--vf-color-slate) 35%, transparent); padding: 0; }
.vf-touch__slot.is-active { border-color: var(--vf-color-accent); }
.vf-touch__slot img { width: 22px; height: 22px; image-rendering: pixelated; }
.vf-touch__hint { position: absolute; left: 50%; bottom: max(8px, env(safe-area-inset-bottom)); transform: translateX(-50%); font-size: 9px; letter-spacing: 0.08em; text-transform: uppercase; color: color-mix(in srgb, var(--vf-color-mist) 50%, transparent); white-space: nowrap; }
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
  style.textContent = STYLES;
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
  private movePointer: number | null = null;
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
      <div class="vf-touch__stick" data-stick role="group" aria-label="Move"><div class="vf-touch__knob" data-knob></div></div>
      <div class="vf-touch__look" data-look role="group" aria-label="Look"></div>
      <div class="vf-touch__actions">
        <button class="vf-touch__button vf-touch__button--jump" type="button" data-action="jump">Jump</button>
        <button class="vf-touch__button vf-touch__button--mine" type="button" data-action="mine">Mine</button>
        <button class="vf-touch__button vf-touch__button--place" type="button" data-action="place">Place</button>
        <button class="vf-touch__button vf-touch__button--inventory" type="button" data-action="inventory">Bag</button>
        <button class="vf-touch__button vf-touch__button--settings" type="button" data-action="settings">Gear</button>
      </div>
      <div class="vf-touch__hotbar" data-hotbar role="group" aria-label="Hotbar"></div>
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
          options.onMine(true);
        });
        const release = (): void => {
          button.classList.remove('is-down');
          options.onMine(false);
        };
        button.addEventListener('pointerup', release);
        button.addEventListener('pointercancel', release);
        button.addEventListener('pointerleave', release);
        continue;
      }
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        button.classList.add('is-down');
        if (action === 'jump') options.onJump();
        else if (action === 'place') options.onPlace();
        else if (action === 'inventory') options.onInventory();
        else if (action === 'settings') options.onSettings();
      });
      const release = (): void => button.classList.remove('is-down');
      button.addEventListener('pointerup', release);
      button.addEventListener('pointercancel', release);
      button.addEventListener('pointerleave', release);
    }

    const strip = element.querySelector<HTMLElement>('[data-hotbar]');
    for (let slot = 0; slot < 9; slot += 1) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'vf-touch__slot';
      button.dataset['slot'] = String(slot);
      button.setAttribute('aria-label', `Hotbar slot ${slot + 1}`);
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        options.onHotbar(slot);
      });
      strip?.append(button);
    }

    this.setVisible(isTouchDevice());
    (options.root ?? document.body).append(element);
  }

  setHotbar(items: ReadonlyArray<{ src: string; label: string } | null>, selected: number): void {
    const strip = this.element.querySelector<HTMLElement>('[data-hotbar]');
    if (!strip) return;
    strip.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach((slot, index) => {
      const item = items[index] ?? null;
      slot.replaceChildren();
      slot.classList.toggle('is-active', index === selected);
      if (item) {
        const image = document.createElement('img');
        image.src = item.src;
        image.alt = item.label;
        slot.append(image);
      }
    });
  }

  setVisible(visible: boolean): void {
    this.element.hidden = !visible;
    if (!visible) this.reset();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.reset();
    this.element.remove();
  }

  private readonly onStickDown = (event: PointerEvent): void => {
    if (this.movePointer !== null) return;
    event.preventDefault();
    this.movePointer = event.pointerId;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.updateStick(event);
  };

  private readonly onStickMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.movePointer) return;
    event.preventDefault();
    this.updateStick(event);
  };

  private readonly onStickUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.movePointer) return;
    this.movePointer = null;
    this.knob.style.transform = 'translate(0px, 0px)';
    this.options.onMove(0, 0);
  };

  private updateStick(event: PointerEvent): void {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const radius = rect.width * 0.34;
    let dx = event.clientX - (rect.left + rect.width / 2);
    let dy = event.clientY - (rect.top + rect.height / 2);
    const length = Math.hypot(dx, dy);
    if (length > radius) {
      dx = (dx / length) * radius;
      dy = (dy / length) * radius;
    }
    this.knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    this.options.onMove(dx / radius, dy / radius);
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
    this.movePointer = null;
    this.lookPointer = null;
    this.knob.style.transform = 'translate(0px, 0px)';
    for (const button of this.buttons) button.classList.remove('is-down');
    this.options.onMove(0, 0);
    this.options.onMine(false);
  }
}
