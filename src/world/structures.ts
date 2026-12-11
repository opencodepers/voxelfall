/**
 * Deterministic phase 4 structures.
 *
 * Sites live on a world-space grid and are rebuilt into every chunk they
 * intersect, so a village or bridge streams and meshes like normal terrain.
 * Builders only use existing block ids and never touch the DOM or Three.
 *
 * The work lives in small modules beside this one; this file keeps the public
 * names every other module imports, so no import path outside it changes.
 */

export type {
  StructureSite,
  StructureTerrainQuery,
  StructureTerrainSample,
  StructureType,
} from './structures-data';
export {
  collectChunkSites,
  findStructureSiteNear,
  siteCoversPoint,
  spawnVillageSite,
  writeStructures,
} from './structures-place';
