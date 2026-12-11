/**
 * Villagers: three soft-cloth figures per village. In the day they walk the
 * lane and the plaza rim; at night two go to their door and one keeps the
 * campfire. The walk rules live in `villager-routes.ts`.
 */

import type { MobKind, MobRenderState, Vec3 } from '../contracts';
import {
  VILLAGER_COUNT,
  isNight,
  nightTarget,
  stepVillager,
  villageRoutes,
  type BlockAt,
  type RouteHouse,
  type VillagerRoute,
  type VillagerState,
} from './villager-routes';

export class VillagerManager {
  private routes: VillagerRoute[] = [];
  private states: VillagerState[] = [];
  private siteKey = '';

  get count(): number {
    return this.states.length;
  }

  /** Build the routes once for a village site. */
  ensure(site: { x: number; z: number }, plazaY: number, houses: readonly RouteHouse[]): void {
    const key = `${site.x},${site.z},${plazaY}`;
    if (key === this.siteKey) return;
    this.siteKey = key;
    this.routes = villageRoutes(site, plazaY, houses);
    this.states = this.routes.map((route) => ({
      x: route.lane[0]!.x,
      y: route.lane[0]!.y,
      z: route.lane[0]!.z,
      yaw: 0,
      step: 1,
      pause: 0.5 + route.id * 0.4,
      moving: false,
    }));
  }

  clear(): void {
    this.routes = [];
    this.states = [];
    this.siteKey = '';
  }

  update(dt: number, timeOfDay: number, get: BlockAt): void {
    const night = isNight(timeOfDay);
    for (let index = 0; index < this.states.length; index += 1) {
      const state = this.states[index]!;
      const route = this.routes[index]!;
      if (night) {
        stepVillager(state, nightTarget(route, route.id), dt, get);
        continue;
      }
      if (state.pause > 0) {
        state.pause -= dt;
        state.moving = false;
        continue;
      }
      const target = route.lane[state.step % route.lane.length]!;
      stepVillager(state, target, dt, get);
      if (!state.moving) {
        state.pause = 1.2 + route.id * 0.3;
        state.step = (state.step + 1) % route.lane.length;
      }
    }
  }

  getRenderStates(): MobRenderState[] {
    return this.states.map((state, index) => ({
      id: 70000 + index,
      // The renderer's MobKind union is closed; the model dispatch accepts this
      // extra kind at run time.
      kind: 'villager' as unknown as MobKind,
      position: { x: state.x, y: state.y, z: state.z },
      yaw: state.yaw,
      health: 1,
      maxHealth: 1,
      flash: 0,
    }));
  }

  /** Test-only probe, mounted only on the debug URL. */
  publish(): void {
    if (typeof window === 'undefined' || !window.location.search.includes('debug=1')) return;
    (window as unknown as { __vfVillagers?: unknown }).__vfVillagers = {
      count: this.states.length,
      list: () =>
        this.states.map((state) => ({
          x: state.x,
          y: state.y,
          z: state.z,
          moving: state.moving,
        })),
    };
  }

  /**
   * The villager the player looks at within reach: the closest one whose
   * chest is near the look ray. Null when none is in view.
   */
  nearest(eye: Vec3, direction: Vec3, maxDist: number): number | null {
    let best: number | null = null;
    let bestScore = -Infinity;
    this.states.forEach((state, index) => {
      const dx = state.x - eye.x;
      const dy = state.y + 0.9 - eye.y;
      const dz = state.z - eye.z;
      const distance = Math.hypot(dx, dy, dz);
      if (distance > maxDist || distance < 0.01) return;
      const dot = (dx * direction.x + dy * direction.y + dz * direction.z) / distance;
      if (dot < 0.35) return;
      const score = dot * 2 - distance * 0.1;
      if (score > bestScore) {
        bestScore = score;
        best = index;
      }
    });
    return best;
  }

  /** Positions for the check and the capture rig. */
  positions(): Vec3[] {
    return this.states.map((state) => ({ x: state.x, y: state.y, z: state.z }));
  }

  /** True when every villager stands within reach of its night waypoint. */
  atNightSpots(): boolean {
    return this.states.every((state, index) => {
      const route = this.routes[index]!;
      const target = nightTarget(route, route.id);
      return Math.hypot(state.x - target.x, state.z - target.z) <= 1.6;
    });
  }

  get size(): number {
    return VILLAGER_COUNT;
  }
}
