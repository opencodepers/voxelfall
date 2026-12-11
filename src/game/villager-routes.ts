/**
 * Villager routes and walk rules. Pure logic, no DOM: the village-life check
 * runs this file directly.
 *
 * Each villager gets a door step, a place beside the campfire and a short lane
 * loop, all fixed at build time. There is no pathfinding: a villager walks
 * straight at its next waypoint and stops when the next cell has no floor or is
 * blocked, so it never walks through a wall or off a ledge.
 */

import type { Vec3 } from '../contracts';

export type BlockAt = (x: number, y: number, z: number) => number;

/** A house plan as the routes need it. */
export interface RouteHouse {
  readonly dx: number;
  readonly dz: number;
  readonly facing: 1 | -1;
}

export interface VillagerRoute {
  readonly id: number;
  /** Door step: where the villager stands at night. */
  readonly door: Vec3;
  /** Beside the campfire: the one who keeps the fire until dawn. */
  readonly fire: Vec3;
  /** Day waypoints: the lane and the plaza rim. */
  readonly lane: readonly Vec3[];
}

export interface VillagerState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Index of the current day waypoint. */
  step: number;
  pause: number;
  moving: boolean;
}

export const VILLAGER_COUNT = 3;
export const VILLAGER_SPEED = 1.1;
/** Night starts and ends here, as a 0..1 day clock. */
export const NIGHT_START = 0.78;
export const NIGHT_END = 0.24;
/** How far a villager may stand from its night waypoint. */
export const NIGHT_REACH = 1.6;

export function isNight(timeOfDay: number): boolean {
  return timeOfDay > NIGHT_START || timeOfDay < NIGHT_END;
}

/** The campfire centre, relative to the village centre. */
export const FIRE_OFFSET = { x: -3, z: 3 } as const;
/** The well centre, relative to the village centre. */
export const WELL_OFFSET = { x: 3, z: -3 } as const;

/** Three routes: two villagers go home at night, one keeps the fire. */
export function villageRoutes(
  site: { x: number; z: number },
  plazaY: number,
  houses: readonly RouteHouse[],
): VillagerRoute[] {
  const routes: VillagerRoute[] = [];
  for (let index = 0; index < VILLAGER_COUNT; index += 1) {
    const house = houses[index % houses.length]!;
    const door = {
      x: site.x + house.dx,
      y: plazaY + 1,
      // The gate cell of the plot: cleared ground, so the walk home is short.
      z: site.z + house.dz + house.facing * 5,
    };
    const fire = { x: site.x + FIRE_OFFSET.x + 2, y: plazaY + 1, z: site.z + FIRE_OFFSET.z };
    // The plaza rim, clear of the campfire at (-3,3) and the well at (3,-3).
    const lane: Vec3[] = [
      door,
      { x: site.x, y: plazaY + 1, z: site.z + 3 },
      { x: site.x + 3, y: plazaY + 1, z: site.z },
      { x: site.x, y: plazaY + 1, z: site.z - 3 },
      { x: site.x - 3, y: plazaY + 1, z: site.z },
    ];
    routes.push({ id: index, door, fire, lane });
  }
  return routes;
}

/**
 * The top solid block under a column, or null when the cell is blocked or has
 * no floor within a few blocks. This is the whole collision rule for a villager.
 */
export function groundTop(get: BlockAt, x: number, y: number, z: number): number | null {
  // A plot floor may sit a couple of blocks below the plaza, so the scan is
  // wide enough to find it and snap the villager down onto it.
  for (let yy = y + 2; yy >= y - 3; yy -= 1) {
    if (get(x, yy, z) <= 0) continue;
    if (get(x, yy + 1, z) !== 0 || get(x, yy + 2, z) !== 0) return null;
    return yy;
  }
  return null;
}

/** Move one step toward a target. A blocked step stops the villager. */
export function stepVillager(v: VillagerState, target: Vec3, dt: number, get: BlockAt): void {
  // Snap onto the ground first: a waypoint may sit a block or two above or
  // below the floor the villager actually stands on.
  const here = groundTop(get, Math.floor(v.x), Math.floor(v.y), Math.floor(v.z));
  if (here !== null) v.y = here + 1;
  const dx = target.x - v.x;
  const dz = target.z - v.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 0.35) {
    v.moving = false;
    return;
  }
  const step = Math.min(distance, VILLAGER_SPEED * dt);
  const nx = v.x + (dx / distance) * step;
  const nz = v.z + (dz / distance) * step;
  const move = (x: number, z: number): boolean => {
    const ground = groundTop(get, Math.floor(x), Math.floor(v.y), Math.floor(z));
    if (ground === null) return false;
    v.x = x;
    v.z = z;
    v.y = ground + 1;
    return true;
  };
  // Straight at the target first, then one axis at a time, so a fence corner
  // or a lamp post turns the villager instead of stopping it.
  if (!move(nx, nz) && !move(nx, v.z) && !move(v.x, nz)) {
    v.moving = false;
    return;
  }
  v.yaw = Math.atan2(-dx, -dz);
  v.moving = true;
}

/** The waypoint a villager walks to now: its door or the fire at night. */
export function nightTarget(route: VillagerRoute, id: number): Vec3 {
  return id === 0 ? route.fire : route.door;
}
