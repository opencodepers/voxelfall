/**
 * Rain: thin grey-blue streaks that fall only where the sky is open, plus a few
 * flat puddle plates on low flat ground. Both reuse the shared particle pool,
 * so there is no new mesh per block.
 */

import type { ParticlePool, ParticleSpot } from './particles';
import { weather } from './weather';

export type BlockAt = (x: number, y: number, z: number) => number;

/** Blocks above the top solid block where a streak starts. */
const DROP_HEIGHT = 7;
/** Half width of the column field around the player, in blocks. */
const SPREAD = 9;
const SPAWN_EVERY = 0.05;
const PUDDLE_EVERY = 1.1;

/**
 * Where a drop starts in one column, or null when the column is closed.
 * The top solid block is the roof or the ground, so a drop always starts above
 * it: rain never falls inside a house.
 */
export function rainSpot(get: BlockAt, x: number, y: number, z: number, reach = 14): ParticleSpot | null {
  for (let yy = y + reach; yy >= y - 3; yy -= 1) {
    if (get(x, yy, z) <= 0) continue;
    if (get(x, yy + 1, z) !== 0) return null;
    return { x, y: yy + 1 + DROP_HEIGHT, z };
  }
  return null;
}

/** A flat, low spot for a puddle plate, or null when the ground is not flat. */
export function puddleSpot(get: BlockAt, x: number, y: number, z: number): ParticleSpot | null {
  const id = get(x, y, z);
  if (id <= 0 || get(x, y + 1, z) !== 0) return null;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    if (get(x + dx, y, z + dz) !== id) return null;
    if (get(x + dx, y + 1, z + dz) !== 0) return null;
  }
  return { x, y: y + 1, z };
}

export class Rain {
  private spawnIn = 0;
  private puddleIn = PUDDLE_EVERY;

  update(dt: number, particles: ParticlePool, get: BlockAt, x: number, y: number, z: number): void {
    const amount = weather.rain;
    if (amount <= 0.01) return;
    this.spawnIn -= dt;
    if (this.spawnIn <= 0) {
      this.spawnIn = SPAWN_EVERY;
      const drops = Math.max(1, Math.round(amount * 24));
      for (let index = 0; index < drops; index += 1) {
        const dx = Math.round((Math.random() - 0.5) * SPREAD * 2);
        const dz = Math.round((Math.random() - 0.5) * SPREAD * 2);
        const spot = rainSpot(get, Math.floor(x) + dx, Math.floor(y), Math.floor(z) + dz);
        if (spot) particles.rain(spot, weather.wind);
      }
    }
    this.puddleIn -= dt;
    if (this.puddleIn > 0) return;
    this.puddleIn = PUDDLE_EVERY;
    if (weather.wet < 0.4) return;
    for (let index = 0; index < 2; index += 1) {
      const dx = Math.round((Math.random() - 0.5) * 16);
      const dz = Math.round((Math.random() - 0.5) * 16);
      const spot = puddleSpot(get, Math.floor(x) + dx, Math.floor(y) - 1, Math.floor(z) + dz);
      if (spot) particles.puddle(spot);
    }
  }

  clear(): void {
    this.spawnIn = 0;
    this.puddleIn = PUDDLE_EVERY;
  }
}
