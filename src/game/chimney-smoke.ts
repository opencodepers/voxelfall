/**
 * Chimney smoke: a column of warm-grey puffs from every village chimney near
 * the player. Eight puffs stack per puff, the rise is slow, and the wind leans
 * the column so it reads from the plaza.
 *
 * The scan is rare, the pool is capped, and the emitter only needs a block
 * reader, so the village checker can run it without a browser.
 */

import { BlockIds } from '../world/blocks';
import type { ParticlePool, ParticleSpot } from './particles';

/** The block a chimney column ends in; the smoke starts just above it. */
export const CHIMNEY_BLOCK: number = BlockIds.chimney;
/** Puff cube edge in metres. The old value was 0.3; this must stay above it. */
export const SMOKE_SIZE = 1.05;
/** Puffs stacked per puff, so a column reads at distance. */
export const SMOKE_PER_PUFF = 8;
/** Upward speed in metres per second, slow on purpose. */
export const SMOKE_RISE = 0.35;
/** Sideways lean, so the wind moves the column. */
export const SMOKE_WIND = 0.05;
/** Blocks scanned around the player for chimney tops. */
const SCAN_RADIUS = 32;
/** Rescan when the player has moved this far, so the cost is paid rarely. */
const MOVE_EVERY = 8;
const SCAN_EVERY = 4;
/** Seconds between two puff groups, per chimney. */
const PUFF_EVERY = 0.8;

export type BlockAt = (x: number, y: number, z: number) => number;

/**
 * The air cell above every chimney top within radius of a point. Reads down
 * from above the roof, so a chimney under a tree still stops at its own top.
 */
export function findChimneyTops(
  get: BlockAt,
  x: number,
  y: number,
  z: number,
  radius = SCAN_RADIUS,
): ParticleSpot[] {
  const tops: ParticleSpot[] = [];
  for (let dz = -radius; dz <= radius; dz += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      for (let yy = y + 14; yy >= y - 2; yy -= 1) {
        if (get(x + dx, yy, z + dz) !== CHIMNEY_BLOCK) continue;
        if (get(x + dx, yy + 1, z + dz) === BlockIds.air) tops.push({ x: x + dx, y: yy + 1, z: z + dz });
        break;
      }
    }
  }
  return tops;
}

export class ChimneySmoke {
  private tops: ParticleSpot[] = [];
  private scanIn = 0;
  private puffIn = PUFF_EVERY;
  private lastX = Number.NaN;
  private lastZ = Number.NaN;

  update(dt: number, particles: ParticlePool, get: BlockAt, x: number, y: number, z: number, wind = 0.5): void {
    this.scanIn -= dt;
    const moved = Math.hypot(x - this.lastX, z - this.lastZ);
    if (this.scanIn <= 0 || !(moved < MOVE_EVERY)) {
      this.scanIn = SCAN_EVERY;
      this.lastX = x;
      this.lastZ = z;
      this.tops = findChimneyTops(get, Math.floor(x), Math.floor(y), Math.floor(z)).slice(0, 8);
    }
    this.puffIn -= dt;
    if (this.puffIn > 0) return;
    this.puffIn = PUFF_EVERY;
    for (const top of this.tops) {
      // Always start above the chimney block itself: smoke never enters the room.
      for (let stack = 0; stack < SMOKE_PER_PUFF; stack += 1) {
        particles.smoke({ x: top.x, y: top.y + stack * 0.3, z: top.z }, wind);
      }
    }
  }

  clear(): void {
    this.tops = [];
    this.scanIn = 0;
    this.puffIn = PUFF_EVERY;
  }
}
