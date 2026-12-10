/**
 * Polled gamepad input. No library and no event listeners: the app calls
 * update() once per frame and reads getState().
 *
 * Standard mapping:
 *   left stick  move, right stick look
 *   A / cross   jump, RT mine, LT place
 *   Y / triangle inventory, Start settings
 */

import type { InputMode } from '../contracts';

export interface GamepadState {
  connected: boolean;
  moveX: number;
  moveY: number;
  lookX: number;
  lookY: number;
  /** True for one poll on the press edge. */
  jump: boolean;
  /** Held while the trigger is down. */
  mine: boolean;
  /** Infantry: true for one poll on the press edge. */
  place: boolean;
  /** True for one poll on the press edge. */
  inventory: boolean;
  /** True for one poll on the press edge. */
  settings: boolean;
}

export const GAMEPAD_LAYOUT = {
  move: 'Left stick',
  look: 'Right stick',
  jump: 'A / Cross',
  mine: 'RT',
  place: 'LT',
  inventory: 'Y / Triangle',
  settings: 'Start / Options',
} as const;

const DEADZONE = 0.18;

function applyDeadzone(value: number): number {
  if (Math.abs(value) < DEADZONE) return 0;
  const sign = value < 0 ? -1 : 1;
  return sign * ((Math.abs(value) - DEADZONE) / (1 - DEADZONE));
}

function buttonPressed(pad: Gamepad, index: number): boolean {
  const button = pad.buttons[index];
  return Boolean(button && (button.pressed || button.value > 0.5));
}

function triggerValue(pad: Gamepad, index: number): number {
  const button = pad.buttons[index];
  return button ? Math.max(button.value, button.pressed ? 1 : 0) : 0;
}

export class GamepadInput {
  private state: GamepadState = {
    connected: false,
    moveX: 0,
    moveY: 0,
    lookX: 0,
    lookY: 0,
    jump: false,
    mine: false,
    place: false,
    inventory: false,
    settings: false,
  };
  private previousJump = false;
  private previousPlace = false;
  private previousInventory = false;
  private previousSettings = false;
  private padIndex: number | null = null;

  get connected(): boolean {
    return this.state.connected;
  }

  getState(): GamepadState {
    return this.state;
  }

  /** Poll the browser once per frame. Safe when no gamepad is connected. */
  update(): GamepadState {
    let pad: Gamepad | null = null;
    try {
      const pads = navigator.getGamepads?.() ?? [];
      if (this.padIndex !== null && pads[this.padIndex]) {
        pad = pads[this.padIndex] ?? null;
      } else {
        for (const candidate of pads) {
          if (candidate?.connected) {
            pad = candidate;
            this.padIndex = candidate.index;
            break;
          }
        }
      }
    } catch {
      pad = null;
    }

    if (!pad) {
      this.padIndex = null;
      this.state = {
        connected: false,
        moveX: 0,
        moveY: 0,
        lookX: 0,
        lookY: 0,
        jump: false,
        mine: false,
        place: false,
        inventory: false,
        settings: false,
      };
      this.previousJump = false;
      this.previousPlace = false;
      this.previousInventory = false;
      this.previousSettings = false;
      return this.state;
    }

    const moveX = applyDeadzone(pad.axes[0] ?? 0);
    const moveY = applyDeadzone(pad.axes[1] ?? 0);
    const lookX = applyDeadzone(pad.axes[2] ?? 0);
    const lookY = applyDeadzone(pad.axes[3] ?? 0);
    const jump = buttonPressed(pad, 0);
    const inventory = buttonPressed(pad, 3);
    const settings = buttonPressed(pad, 9);
    const mine = triggerValue(pad, 7) > 0.35 || buttonPressed(pad, 5);
    const place = triggerValue(pad, 6) > 0.35 || buttonPressed(pad, 4);

    this.state = {
      connected: true,
      moveX,
      moveY,
      lookX,
      lookY,
      jump: jump && !this.previousJump,
      mine,
      place: place && !this.previousPlace,
      inventory: inventory && !this.previousInventory,
      settings: settings && !this.previousSettings,
    };
    this.previousJump = jump;
    this.previousPlace = place;
    this.previousInventory = inventory;
    this.previousSettings = settings;
    return this.state;
  }

  dispose(): void {
    this.padIndex = null;
    this.state = { ...this.state, connected: false };
  }
}

/** Pick the most useful input mode for hints and touch visibility. */
export function detectInputMode(): InputMode {
  try {
    const pads = navigator.getGamepads?.() ?? [];
    for (const pad of pads) {
      if (pad?.connected) return 'gamepad';
    }
  } catch {
    // Fall through to touch/keyboard detection.
  }
  if (typeof window !== 'undefined' && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window)) {
    return 'touch';
  }
  return 'keyboard';
}
