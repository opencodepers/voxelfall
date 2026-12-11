/**
 * Warm light: a slow mote of unlit colour beside every torch and hanging light
 * near the player, so a room and its windows read warm at night.
 *
 * This is a particle, not a light engine: no block light is computed.
 */

import { BlockIds } from '../world/blocks';
import type { ParticlePool, ParticleSpot } from './particles';

/** Blocks scanned around the player for lights. */
const SCAN_RADIUS = 10;
const SCAN_EVERY = 2;
const MOTE_EVERY = 0.35;

export type BlockAt = (x: number, y: number, z: number) => number;

/** Every torch, lantern and hanging light within radius of a point. */
export function findLights(get: BlockAt, x: number, y: number, z: number, radius = SCAN_RADIUS): ParticleSpot[] {
  const lights: ParticleSpot[] = [];
  for (let dy = -2; dy <= 3; dy += 1) {
    for (let dz = -radius; dz <= radius; dz += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const id = get(x + dx, y + dy, z + dz);
        if (id === BlockIds.torch || id === BlockIds.glowshard) lights.push({ x: x + dx, y: y + dy, z: z + dz });
      }
    }
  }
  return lights.slice(0, 12);
}

export class WarmLight {
  private lights: ParticleSpot[] = [];
  private scanIn = 0;
  private moteIn = 0;
  private lastX = Number.NaN;
  private lastZ = Number.NaN;

  update(dt: number, particles: ParticlePool, get: BlockAt, x: number, y: number, z: number): void {
    this.scanIn -= dt;
    const moved = Math.hypot(x - this.lastX, z - this.lastZ);
    if (this.scanIn <= 0 || !(moved < 4)) {
      this.scanIn = SCAN_EVERY;
      this.lastX = x;
      this.lastZ = z;
      this.lights = findLights(get, Math.floor(x), Math.floor(y), Math.floor(z));
    }
    this.moteIn -= dt;
    if (this.moteIn > 0) return;
    this.moteIn = MOTE_EVERY;
    for (const light of this.lights) particles.glow(light);
  }

  clear(): void {
    this.lights = [];
    this.scanIn = 0;
    this.moteIn = 0;
  }
}
