/**
 * Shared animal types and limits. Kept apart so the manager and the walk rules
 * can both use them without a cycle.
 */

import type { Vec3 } from '../contracts';
import { BlockIds } from '../world/blocks';

export type AnimalKind = 'cow' | 'sheep' | 'chicken' | 'bird';

export interface AnimalWorld {
  getBlock(x: number, y: number, z: number): number;
  surfaceY(x: number, z: number): number;
  isChunkLoaded?(x: number, z: number): boolean;
}

export interface SpawnAnchor {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface Animal {
  id: number;
  kind: AnimalKind;
  position: Vec3;
  target: Vec3;
  anchor: Vec3;
  yaw: number;
  pause: number;
  phase: number;
  radius: number;
  speed: number;
  moving: boolean;
}

/** Hard cap on all animals, so the update and draw cost stays bounded. */
export const MAX_ANIMALS = 20;
export const MAX_BIRDS = 7;
export const MAX_CHICKENS = 3;
export const MAX_HERDS = 3;

export function isLiquid(id: number): boolean {
  return id === BlockIds.brine || id === BlockIds.lava;
}
