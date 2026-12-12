/**
 * Thin re-export shim so tools/check can bundle the world generator with
 * esbuild without pulling in the app, the DOM or Three.
 */

export { generateChunk, findSpawn, sampleTerrain } from '../../src/world/worldgen';
export { caveGateAllows, isCave } from '../../src/world/terrain-caves';
export { CLIFF_MOUNTAIN } from '../../src/world/terrain-height';
export { chunkStages, slowColumns, setBenchChunks } from '../../src/world/worldgen';
export type { Biome, TerrainSample, SpawnPoint } from '../../src/world/worldgen';
export { CHUNK_SIZE, CHUNK_HEIGHT, chunkIndex } from '../../src/contracts';
export { BlockIds } from '../../src/world/blocks';
export { spawnVillageSite } from '../../src/world/structures';
export { VILLAGE_HOUSES } from '../../src/world/structures-plans';
export { ridgeHeight } from '../../src/world/structures-house';
export {
  CHIMNEY_BLOCK,
  SMOKE_PER_PUFF,
  SMOKE_SIZE,
  findChimneyTops,
} from '../../src/game/chimney-smoke';
export type { StructureSite } from '../../src/world/structures';
