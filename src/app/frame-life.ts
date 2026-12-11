/**
 * One update call for all life: the original mobs and the farm animals.
 * The frame loop calls this once and gets one render list back.
 */

import type { MobRenderState, Vec3 } from '../contracts';
import type { AnimalManager } from '../game/animals';
import type { MobManager, MobWorld } from '../game/mobs';
import type { SpawnPoint } from '../world/worldgen';

export function updateLife(
  mobs: MobManager,
  animals: AnimalManager,
  dt: number,
  player: Vec3,
  timeOfDay: number,
  biome: string,
  world: MobWorld,
  spawn: SpawnPoint,
): MobRenderState[] {
  mobs.update(dt, player, timeOfDay, biome, world);
  animals.update(dt, world, spawn);
  return [...mobs.getRenderStates(), ...animals.getRenderStates()];
}
