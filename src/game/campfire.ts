/**
 * The plaza campfire: flame puffs, a thin smoke column and warm motes, plus a
 * quiet crackle from the existing audio. It reads the ember block the plaza
 * builder placed, so the fire and its light always sit in the same spot.
 */

import { audio } from '../audio/audio';
import { BlockIds } from '../world/blocks';
import type { ParticlePool, ParticleSpot } from './particles';

export type BlockAt = (x: number, y: number, z: number) => number;

/** The block the fire burns on; the plaza builder places it. */
export const FIRE_BLOCK: number = BlockIds.emberore;
const SCAN_RADIUS = 8;
const FLAME_EVERY = 0.06;
const CRACKLE_EVERY = 1.4;

/** The ember block of the nearest campfire, or null. */
export function findFire(get: BlockAt, x: number, y: number, z: number, radius = SCAN_RADIUS): ParticleSpot | null {
  for (let dz = -radius; dz <= radius; dz += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      for (let dy = -2; dy <= 2; dy += 1) {
        if (get(x + dx, y + dy, z + dz) !== FIRE_BLOCK) continue;
        return { x: x + dx, y: y + dy, z: z + dz };
      }
    }
  }
  return null;
}

export class Campfire {
  private fire: ParticleSpot | null = null;
  private scanIn = 0;
  private flameIn = 0;
  private crackleIn = CRACKLE_EVERY;

  get spot(): ParticleSpot | null {
    return this.fire;
  }

  update(dt: number, particles: ParticlePool, get: BlockAt, x: number, y: number, z: number): void {
    this.scanIn -= dt;
    if (this.scanIn <= 0) {
      this.scanIn = 2;
      this.fire = findFire(get, Math.floor(x), Math.floor(y), Math.floor(z));
    }
    const fire = this.fire;
    if (!fire) return;
    const near = Math.hypot(fire.x - x, fire.z - z) < 24;
    if (!near) return;

    this.flameIn -= dt;
    if (this.flameIn <= 0) {
      this.flameIn = FLAME_EVERY;
      particles.flame({ x: fire.x, y: fire.y + 1, z: fire.z });
      if (Math.random() < 0.35) particles.smoke({ x: fire.x, y: fire.y + 1, z: fire.z }, 0.6);
      if (Math.random() < 0.2) particles.glow({ x: fire.x, y: fire.y + 1, z: fire.z });
    }

    this.crackleIn -= dt;
    if (this.crackleIn > 0) return;
    this.crackleIn = CRACKLE_EVERY + Math.random() * 1.2;
    if (Math.hypot(fire.x - x, fire.z - z) < 12) audio.footstep('wood');
  }

  clear(): void {
    this.fire = null;
    this.scanIn = 0;
    this.flameIn = 0;
    this.crackleIn = CRACKLE_EVERY;
  }
}
