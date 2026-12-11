/**
 * One update call for all life: the original mobs, the farm animals, the
 * particle pool and the player feel. The frame loop calls this once.
 */

import type { MobRenderState } from '../contracts';
import type { AnimalManager } from '../game/animals';
import { ChimneySmoke } from '../game/chimney-smoke';
import { WarmLight } from '../game/warm-light';
import type { MobManager, MobWorld } from '../game/mobs';
import type { ParticlePool } from '../game/particles';
import type { Player } from '../player/player';
import type { SpawnPoint } from '../world/worldgen';

/** Emitters for the life of the page; each keeps its own block scan. */
const chimneySmoke = new ChimneySmoke();
const warmLight = new WarmLight();

export function updateLife(
  mobs: MobManager,
  animals: AnimalManager,
  particles: ParticlePool,
  player: Player,
  dt: number,
  timeOfDay: number,
  biome: string,
  world: MobWorld,
  spawn: SpawnPoint,
): MobRenderState[] {
  mobs.update(dt, player.position, timeOfDay, biome, world);
  animals.update(dt, world, spawn);
  const { x, y, z } = player.position;
  const blockAt = (bx: number, by: number, bz: number) => world.getBlock(bx, by, bz);
  chimneySmoke.update(dt, particles, blockAt, x, y, z);
  warmLight.update(dt, particles, blockAt, x, y, z);
  player.feel.update(dt, player, world, particles);
  particles.update(dt);
  return [
    ...mobs.getRenderStates(),
    ...animals.getRenderStates(),
    ...particles.getMobStates(),
    player.feel.handState(player),
  ];
}
