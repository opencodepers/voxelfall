/**
 * Village birds: three small dark shapes that circle above the village in the
 * day and settle on a roof at dusk. The loop is a fixed circle around the
 * plaza, so a bird can never fly into a house.
 */

import type { MobKind, MobRenderState, Vec3 } from '../contracts';
import { isNight } from './villager-routes';

export type BlockAt = (x: number, y: number, z: number) => number;

export interface BirdState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  phase: number;
  radius: number;
  speed: number;
  landed: boolean;
}

export const BIRD_COUNT = 3;
/** Height above the plaza floor for the day loop. */
export const BIRD_HEIGHT = 14;
/** Birds stay at least this far above the plaza floor. */
export const BIRD_FLOOR = 8;

/** The perch: the ridge of the first house, above the roof. */
export function perchPoint(site: { x: number; z: number }, plazaY: number, house: { dx: number; dz: number }): Vec3 {
  return { x: site.x + house.dx + 0.5, y: plazaY + 10, z: site.z + house.dz + 0.5 };
}

export class VillageBirds {
  private birds: BirdState[] = [];
  private perch: Vec3 = { x: 0, y: 0, z: 0 };
  private siteKey = '';

  get count(): number {
    return this.birds.length;
  }

  ensure(site: { x: number; z: number }, plazaY: number, house: { dx: number; dz: number }): void {
    const key = `${site.x},${site.z},${plazaY}`;
    if (key === this.siteKey) return;
    this.siteKey = key;
    this.perch = perchPoint(site, plazaY, house);
    this.birds = Array.from({ length: BIRD_COUNT }, (_, index) => {
      const phase = (index / BIRD_COUNT) * Math.PI * 2;
      return {
        x: site.x + Math.cos(phase) * 10,
        y: plazaY + BIRD_HEIGHT,
        z: site.z + Math.sin(phase) * 10,
        yaw: 0,
        phase,
        radius: 9 + index * 2,
        speed: 0.16 + index * 0.03,
        landed: false,
      };
    });
  }

  clear(): void {
    this.birds = [];
    this.siteKey = '';
  }

  update(dt: number, timeOfDay: number, site: { x: number; z: number }, plazaY: number): void {
    const night = isNight(timeOfDay);
    for (const bird of this.birds) {
      if (night) {
        // Fly to the perch and settle: a short glide, then a still bird.
        const dx = this.perch.x - bird.x;
        const dz = this.perch.z - bird.z;
        const dy = this.perch.y - bird.y;
        const distance = Math.hypot(dx, dz, dy);
        if (distance > 0.4) {
          const step = Math.min(distance, 6 * dt);
          bird.x += (dx / distance) * step;
          bird.z += (dz / distance) * step;
          bird.y += (dy / distance) * step;
          bird.yaw = Math.atan2(-dx, -dz);
          bird.landed = false;
        } else {
          bird.landed = true;
        }
        continue;
      }
      bird.landed = false;
      bird.phase += dt * bird.speed;
      bird.x = site.x + Math.cos(bird.phase) * bird.radius;
      bird.z = site.z + Math.sin(bird.phase) * bird.radius;
      bird.y = plazaY + BIRD_HEIGHT + Math.sin(bird.phase * 2) * 0.8;
      bird.yaw = Math.atan2(Math.sin(bird.phase), -Math.cos(bird.phase));
    }
  }

  getRenderStates(): MobRenderState[] {
    return this.birds.map((bird, index) => ({
      id: 71000 + index,
      kind: 'villagebird' as unknown as MobKind,
      position: { x: bird.x, y: bird.y, z: bird.z },
      yaw: bird.yaw,
      health: 1,
      maxHealth: 1,
      flash: 0,
    }));
  }

  /** True when every bird sits on the perch. */
  allLanded(): boolean {
    return this.birds.length > 0 && this.birds.every((bird) => bird.landed);
  }

  /** True when every bird flies above the tree line. */
  allHigh(plazaY: number): boolean {
    return this.birds.every((bird) => bird.y >= plazaY + BIRD_FLOOR);
  }

  positions(): Vec3[] {
    return this.birds.map((bird) => ({ x: bird.x, y: bird.y, z: bird.z }));
  }

  get perchPoint(): Vec3 {
    return { ...this.perch };
  }
}
