/**
 * One update call for all life: the original mobs, the farm animals, the
 * particle pool and the player feel. The frame loop calls this once.
 */

import { audio } from '../audio/audio';
import type { MobRenderState, Vec3 } from '../contracts';
import type { AnimalManager } from '../game/animals';
import { Campfire, findFire, type BlockAt } from '../game/campfire';
import { ChimneySmoke } from '../game/chimney-smoke';
import { Rain } from '../game/rain';
import { VillageBirds } from '../game/village-birds';
import { FIRE_OFFSET } from '../game/villager-routes';
import { VillagerManager } from '../game/villagers';
import { WarmLight } from '../game/warm-light';
import { weather } from '../game/weather';
import type { MobManager, MobWorld } from '../game/mobs';
import type { ParticlePool, ParticleSpot } from '../game/particles';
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
/** The reader and position of the last life frame, for the build probe. */
let lastLife: { get: BlockAt; x: number; y: number; z: number } | null = null;
/** The ember block the last life frame found, so the renderer can draw flames. */
let lastFire: ParticleSpot | null = null;

/** The campfire the last frame found, or null before the first frame. */
/** Capture-only switches: skip the campfire plume or the warm-light motes. */
export const captureFlags = { hideFireSprites: false, hideMotes: false };

export function fireSpot(): ParticleSpot | null {
  return lastFire;
}

/**
 * The village build the frame runs: the same ember search and the same villager
 * and bird placement, so a test can ask for it instead of waiting for it.
 */
export function villageBuild(get: BlockAt, x: number, y: number, z: number, radius = 12): ParticleSpot | null {
  const fire = findFire(get, Math.floor(x), Math.floor(y), Math.floor(z), radius);
  if (!fire) return null;
  const site = { x: fire.x - FIRE_OFFSET.x, z: fire.z - FIRE_OFFSET.z };
  const plazaY = fire.y - 1;
  villagers.ensure(site, plazaY, VILLAGE_HOUSES);
  birds.ensure(site, plazaY, VILLAGE_HOUSES[0]!);
  villageSite = { x: site.x, y: plazaY, z: site.z };
  return fire;
}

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
  lastLife = { get: blockAt, x, y, z };
  // The campfire keeps its own scan; fall back to the same village build, so the
  // village life never depends on the order the emitters run in.
  const fire = campfire.spot ?? villageBuild(blockAt, x, y, z);
  lastFire = fire;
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
      // Ask for the village now, through the frame's own build path.
      build: (radius = 12) => {
        if (!lastLife) return { spot: null, villagers: 0, reason: 'no life frame yet' };
        const spot = villageBuild(lastLife.get, lastLife.x, lastLife.y, lastLife.z, radius);
        if (!spot) {
          console.log(
            `__vfCampfire.build: no ember block within ${radius} of ` +
              `${Math.floor(lastLife.x)},${Math.floor(lastLife.y)},${Math.floor(lastLife.z)}`,
          );
          return { spot: null, villagers: villagers.count, reason: 'no ember block in range' };
        }
        return { spot, villagers: villagers.count, site: villageSitePoint() };
      },
    };
  }
  player.feel.update(dt, player, world, particles);
  particles.update(dt);
  return [
    ...mobs.getRenderStates(),
    ...animals.getRenderStates(),
    ...(captureFlags.hideMotes
      ? particles.getMobStates().filter((state) => !String(state.kind).includes('particle:sunGold') && !String(state.kind).includes('particle:glow'))
      : particles.getMobStates()),
    ...villagers.getRenderStates(),
    ...birds.getRenderStates(),
    player.feel.handState(player),
  ];
}
