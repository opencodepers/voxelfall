/**
 * One update call for all life: the mobs, the farm animals, the particle pool,
 * the weather, the campfire, the villagers, the birds and the player feel. The
 * frame loop calls this once.
 */

import { audio } from '../audio/audio';
import type { MobRenderState, Vec3 } from '../contracts';
import type { AnimalManager } from '../game/animals';
import { Campfire, findFire } from '../game/campfire';
import { ChimneySmoke } from '../game/chimney-smoke';
import { Rain } from '../game/rain';
import { VillageBirds } from '../game/village-birds';
import { FIRE_OFFSET } from '../game/villager-routes';
import { VillagerManager } from '../game/villagers';
import { WarmLight } from '../game/warm-light';
import { weather } from '../game/weather';
import type { MobManager, MobWorld } from '../game/mobs';
import type { ParticlePool } from '../game/particles';
import type { Player } from '../player/player';
import { VILLAGE_HOUSES } from '../world/structures-plans';
import type { SpawnPoint } from '../world/worldgen';

/** Emitters for the life of the page; each keeps its own block scan. */
const chimneySmoke = new ChimneySmoke();
const warmLight = new WarmLight();
const rain = new Rain();
const campfire = new Campfire();
const villagers = new VillagerManager();
const birds = new VillageBirds();
/** The village the campfire belongs to, found from the fire block itself. */
let villageSite: { x: number; y: number; z: number } | null = null;
/** Frames the life update has run; a stalled loop shows in the debug pass. */
let lifeFrames = 0;

/** The village centre and plaza floor, or null before the first frame. */
export function villageSitePoint(): { x: number; y: number; z: number } | null {
  return villageSite ? { ...villageSite } : null;
}

/** The villager the player looks at within reach, or null. */
export function villagerInView(eye: Vec3, direction: Vec3, maxDist: number): number | null {
  return villagers.nearest(eye, direction, maxDist);
}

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
  weather.update(dt);
  // A storm rumbles with the existing low thud, so no new audio file is added.
  if (weather.takeThunder()) audio.landThud(1);
  chimneySmoke.update(dt, particles, blockAt, x, y, z, weather.wind);
  warmLight.update(dt, particles, blockAt, x, y, z);
  rain.update(dt, particles, blockAt, x, y, z);
  campfire.update(dt, particles, blockAt, x, y, z);
  // The campfire keeps its own scan; fall back to a direct one, so the village
  // life never depends on the order the emitters run in.
  const fire = campfire.spot ?? findFire(blockAt, Math.floor(x), Math.floor(y), Math.floor(z), 12);
  if (fire) {
    const site = { x: fire.x - FIRE_OFFSET.x, z: fire.z - FIRE_OFFSET.z };
    const plazaY = fire.y - 1;
    villagers.ensure(site, plazaY, VILLAGE_HOUSES);
    birds.ensure(site, plazaY, VILLAGE_HOUSES[0]!);
    villageSite = { x: site.x, y: plazaY, z: site.z };
  }
  villagers.update(dt, timeOfDay, blockAt);
  if (villageSite) birds.update(dt, timeOfDay, villageSite, villageSite.y);
  villagers.publish();
  // Test probes: the campfire search result and a frame stamp, so a missing
  // fire or a stopped life update is visible in a capture log.
  if (typeof window !== 'undefined' && window.location.search.includes('debug=1')) {
    lifeFrames += 1;
    (window as unknown as { __vfCampfire?: unknown }).__vfCampfire = {
      fire: () => (campfire.spot ? { ...campfire.spot } : null),
      site: villageSitePoint(),
      scan: (x: number, y: number, z: number) => findFire(blockAt, Math.floor(x), Math.floor(y), Math.floor(z)),
      life: { frames: lifeFrames, x, y, z, fire, at: blockAt(-3, 32, -61) },
    };
  }
  player.feel.update(dt, player, world, particles);
  particles.update(dt);
  return [
    ...mobs.getRenderStates(),
    ...animals.getRenderStates(),
    ...particles.getMobStates(),
    ...villagers.getRenderStates(),
    ...birds.getRenderStates(),
    player.feel.handState(player),
  ];
}
