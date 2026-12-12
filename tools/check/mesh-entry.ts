/** Exports for the mesh benchmark: the real mesher, the light pass and the generator. */

export { meshChunk } from '../../src/world/mesher';
export { computeChunkLight } from '../../src/world/light';
export { generateChunk, findSpawn } from '../../src/world/worldgen';
export { createDefaultRegistry } from '../../src/world/blocks';
export { CHUNK_SIZE, CHUNK_HEIGHT } from '../../src/contracts';
