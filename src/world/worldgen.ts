/**
 * Deterministic phase 2 world generation.
 *
 * Heightfield continents, two warped river valleys, mountain ranges with snow
 * caps, biome fields, caves, ravines, ores, trees and flowers. Same seed gives
 * the same world on every machine.
 *
 * The work lives in small modules beside this one; this file keeps the public
 * names every other module imports, so no import path outside it changes.
 */

export type { Biome, SpawnPoint, TerrainSample } from './terrain-types';
export { biomeAt, heightAt, sampleTerrain } from './terrain-height';
export { generateChunk } from './terrain-column';
export { chunkStages, slowColumns, setBenchChunks } from './chunk-bench';
export { findSpawn } from './terrain-spawn';
export { caveGateAllows, isCave } from './terrain-caves';
