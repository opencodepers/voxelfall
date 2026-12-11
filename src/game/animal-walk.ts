/**
 * Walk rules for farm animals: dry, loaded, walkable ground; no step over one
 * block; turn back at a chunk edge. Birds circle and never land.
 */

import { BlockIds, SEA_LEVEL } from '../world/blocks';
import { isLiquid, type Animal, type AnimalWorld } from './animal-types';

/** A dry, loaded, solid spot. Meadow-only keeps herds on grass floor. */
export function groundAt(
  x: number,
  z: number,
  world: AnimalWorld,
  meadowOnly: boolean,
): { x: number; y: number; z: number } | null {
  const bx = Math.floor(x);
  const bz = Math.floor(z);
  if (world.isChunkLoaded && !world.isChunkLoaded(bx, bz)) return null;
  const surface = world.surfaceY(bx, bz);
  const block = world.getBlock(bx, surface, bz);
  if (block === BlockIds.air || isLiquid(block)) return null;
  if (isLiquid(world.getBlock(bx, surface + 1, bz))) return null;
  if (isLiquid(world.getBlock(bx, surface + 2, bz))) return null;
  if (meadowOnly && block !== BlockIds.meadow) return null;
  return { x, y: surface + 1.01, z };
}

export function findSpot(
  origin: { x: number; z: number },
  min: number,
  max: number,
  world: AnimalWorld,
  meadowOnly: boolean,
  random: () => number,
): { x: number; y: number; z: number } | null {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const angle = random() * Math.PI * 2;
    const distance = min + random() * (max - min);
    const spot = groundAt(
      origin.x + Math.cos(angle) * distance,
      origin.z + Math.sin(angle) * distance,
      world,
      meadowOnly,
    );
    if (spot) return spot;
  }
  return null;
}

export function pickTarget(animal: Animal, world: AnimalWorld, random: () => number): void {
  const current = world.surfaceY(Math.floor(animal.position.x), Math.floor(animal.position.z));
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const angle = random() * Math.PI * 2;
    const distance = 5 + random() * 15;
    const spot = groundAt(
      animal.position.x + Math.cos(angle) * distance,
      animal.position.z + Math.sin(angle) * distance,
      world,
      false,
    );
    if (!spot) continue;
    if (Math.abs(spot.y - 1.01 - current) > 1) continue;
    animal.target = spot;
    return;
  }
  animal.target = { ...animal.position };
  animal.pause = 1 + random() * 2;
}

export function updateGround(
  animal: Animal,
  dt: number,
  world: AnimalWorld,
  random: () => number,
): void {
  if (animal.pause > 0) {
    animal.pause -= dt;
    animal.moving = false;
    return;
  }
  const dx = animal.target.x - animal.position.x;
  const dz = animal.target.z - animal.position.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 0.4) {
    animal.pause = 1 + random() * 2.5;
    animal.moving = false;
    pickTarget(animal, world, random);
    return;
  }
  const step = Math.min(distance, animal.speed * dt);
  const nextX = animal.position.x + (dx / distance) * step;
  const nextZ = animal.position.z + (dz / distance) * step;
  const next = groundAt(nextX, nextZ, world, false);
  const current = world.surfaceY(Math.floor(animal.position.x), Math.floor(animal.position.z));
  if (!next || Math.abs(next.y - 1.01 - current) > 1) {
    animal.moving = false;
    pickTarget(animal, world, random);
    return;
  }
  animal.position.x = nextX;
  animal.position.z = nextZ;
  animal.position.y = next.y;
  animal.yaw = Math.atan2(-dx, -dz);
  animal.moving = true;
}

export function updateBird(animal: Animal, dt: number, world: AnimalWorld): void {
  animal.phase += dt * animal.speed;
  animal.position.x = animal.anchor.x + Math.cos(animal.phase) * animal.radius;
  animal.position.z = animal.anchor.z + Math.sin(animal.phase) * animal.radius;
  const surface = world.surfaceY(Math.floor(animal.position.x), Math.floor(animal.position.z));
  animal.position.y =
    Math.max(SEA_LEVEL + 14, surface + 18) + Math.sin(animal.phase * 2) * 0.6;
  animal.yaw = Math.atan2(Math.sin(animal.phase), -Math.cos(animal.phase));
  animal.moving = true;
}
