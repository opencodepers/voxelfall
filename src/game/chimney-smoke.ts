/**
 * Chimney smoke: a slow, thin puff from every village chimney near the player.
 *
 * The scan is cheap and rare, the pools are capped, and the emitter only needs
 * a block reader, so the village checker can run it without a browser.
 */

import { BlockIds } from '../world/blocks';
import type { ParticlePool, ParticleSpot } from './particles';

/** The block a chimney column ends in; the smoke starts just above it. */
export const CHIMNEY_BLOCK: number = BlockIds.chimney;
/** Blocks scanned around the player for chimney tops. */
const SCAN_RADIUS = 32;
/** Rescan when the player has moved this far, so the cost is paid rarely. */
const MOVE_EVERY = 8;
const SCAN_EVERY = 4;
/** Seconds between two puffs, per chimney. Slow and thin, not a bonfire. */
const PUFF_EVERY = 0.45;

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

  update(dt: number, particles: ParticlePool, get: BlockAt, x: number, y: number, z: number): void {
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
      particles.smoke(top);
      if (Math.random() < 0.5) particles.smoke(top);
    }
  }

  clear(): void {
    this.tops = [];
    this.scanIn = 0;
    this.puffIn = PUFF_EVERY;
  }
}
