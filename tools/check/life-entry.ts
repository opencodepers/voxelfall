/**
 * Thin re-export shim so tools/check can bundle the village life rules with
 * esbuild without pulling in the app, the DOM or Three.
 */

export {
  VILLAGER_COUNT,
  NIGHT_REACH,
  FIRE_OFFSET,
  WELL_OFFSET,
  isNight,
  villageRoutes,
  stepVillager,
  groundTop,
  nightTarget,
} from '../../src/game/villager-routes';
export type { VillagerRoute, VillagerState, RouteHouse } from '../../src/game/villager-routes';
export { BIRD_COUNT, BIRD_FLOOR, perchPoint } from '../../src/game/village-birds';
export { FIRE_BLOCK, findFire } from '../../src/game/campfire';
export { PLAZA_FIRE, PLAZA_WELL } from '../../src/world/structures-plaza';
export { BlockIds } from '../../src/world/blocks';
export { spawnVillageSite } from '../../src/world/structures';
export { VILLAGE_HOUSES } from '../../src/world/structures-plans';
export { generateChunk, sampleTerrain } from '../../src/world/worldgen';
export { CHUNK_SIZE, CHUNK_HEIGHT } from '../../src/contracts';
