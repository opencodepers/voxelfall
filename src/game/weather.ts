/**
 * Weather: a slow cycle of clear, cloudy, rain and storm, plus the one wind
 * value that drives the rain slant, the chimney smoke and the plant sway.
 *
 * Pure logic, no DOM: the headless weather check runs this file directly.
 */

export type WeatherState = 'clear' | 'cloudy' | 'rain' | 'storm';

export const WEATHER_STATES: readonly WeatherState[] = ['clear', 'cloudy', 'rain', 'storm'];

/** Seconds a state holds before the next one, as [min, max]. */
const HOLD: Record<WeatherState, readonly [number, number]> = {
  clear: [70, 130],
  cloudy: [30, 55],
  rain: [45, 80],
  storm: [16, 28],
};

/** Rain amount each state settles at, 0..1. */
const RAIN: Record<WeatherState, number> = { clear: 0, cloudy: 0, rain: 0.75, storm: 1 };

/** Sky gloom each state settles at, 0..1. */
const GLOOM: Record<WeatherState, number> = { clear: 0, cloudy: 0.22, rain: 0.72, storm: 0.95 };

/** Wind range the check holds the value to. */
export const WIND_MIN = 0.1;
export const WIND_MAX = 1;

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/** The next state after this one: clear, cloudy, rain, then back. */
function nextState(state: WeatherState, roll: number): WeatherState {
  if (state === 'clear') return 'cloudy';
  if (state === 'cloudy') return roll < 0.62 ? 'rain' : 'clear';
  if (state === 'rain') return roll < 0.3 ? 'storm' : 'cloudy';
  return 'cloudy';
}

export class Weather {
  private current: WeatherState = 'clear';
  private hold = 90;
  private clock = 0;
  private rainValue = 0;
  private gloomValue = 0;
  private windValue = 0.4;
  private thunderIn = 0;

  get state(): WeatherState {
    return this.current;
  }

  /** 0..1 rain amount, smoothed so a change takes a few seconds. */
  get rain(): number {
    return this.rainValue;
  }

  /** 0..1 sky gloom, smoothed. */
  get gloom(): number {
    return this.gloomValue;
  }

  /** 0..1 wind strength, always inside WIND_MIN..WIND_MAX. */
  get wind(): number {
    return this.windValue;
  }

  /** 0..1 wet ground tint: only rain and storm give a value above zero. */
  get wet(): number {
    const raining = this.current === 'rain' || this.current === 'storm';
    return raining ? clamp(this.rainValue * 1.3, 0, 1) : 0;
  }

  label(): string {
    return this.current;
  }

  /** Force a state, for the debug hook and the capture rig. */
  force(state: WeatherState): void {
    this.current = state;
    this.hold = HOLD[state][0];
    this.rainValue = RAIN[state];
    this.gloomValue = GLOOM[state];
    this.windValue = this.windTarget();
    this.thunderIn = state === 'storm' ? 2 : 0;
  }

  update(dt: number): void {
    this.clock += dt;
    this.hold -= dt;
    if (this.hold <= 0) {
      const [min, max] = HOLD[this.current];
      this.current = nextState(this.current, Math.random());
      this.hold = min + Math.random() * (max - min);
    }
    // Slow approach, so a state change reads as weather, not a switch.
    const blend = Math.min(1, dt * 0.12);
    this.rainValue += (RAIN[this.current] - this.rainValue) * blend;
    this.gloomValue += (GLOOM[this.current] - this.gloomValue) * blend;
    // The wind follows two long waves, slowly, so it never jumps.
    this.windValue += (this.windTarget() - this.windValue) * Math.min(1, dt * 0.15);
    this.thunderIn = this.current === 'storm' ? this.thunderIn - dt : 0;
  }

  /** The wind the waves and the state ask for right now. */
  private windTarget(): number {
    const wave = 0.42 + 0.26 * Math.sin(this.clock * 0.05) + 0.16 * Math.sin(this.clock * 0.017 + 1.3);
    const lift = this.current === 'storm' ? 0.3 : this.current === 'rain' ? 0.12 : 0;
    return clamp(wave + lift, WIND_MIN, WIND_MAX);
  }

  /** True once every few seconds in a storm, so the frame loop can rumble. */
  takeThunder(): boolean {
    if (this.current !== 'storm' || this.thunderIn > 0) return false;
    this.thunderIn = 6 + Math.random() * 10;
    return true;
  }
}

/** One weather for the page, like the audio engine. */
export const weather = new Weather();
