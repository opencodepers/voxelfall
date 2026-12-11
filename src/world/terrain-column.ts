/**
 * Chunk column generation: block palette, ore, caves, water and the passes that
 * run after the terrain is written.
 */

import { CHUNK_SIZE, type ChunkData } from '../contracts';
import { BlockIds, SEA_LEVEL } from './blocks';
import { createChunkData, getLocalBlock, recomputeHeightmap, setLocalBlock } from './chunk';
import { addBoulders, rockBlock } from './terrain-boulders';
import { addStage, benchEnabled, mark, recordColumn } from './chunk-bench';
import { caveGateAllows, isCave, isRavine } from './terrain-caves';
import { sampleTerrain } from './terrain-height';
import { hash2, hash3 } from './terrain-noise';
import { addTrees } from './terrain-vegetation';
import { dropLooseBlocks } from './structure-support';
import { siteCoversPoint, writeStructures, type StructureTerrainQuery } from './structures';
import type { Biome } from './terrain-types';

/**
 * Surface block for a column. Ground at the waterline gets sand; a steep bank
 * at the waterline gets gravel and stone, because sand would hang off it.
 */
function topBlock(biome: Biome, height: number, seed: number, x: number, z: number, slope: number): number {
  if (height <= SEA_LEVEL + 2 && biome !== 'mountain' && biome !== 'peak') {
    if (slope >= 3) return hash2(x, z, seed + 213) > 0.5 ? BlockIds.gravel : BlockIds.stone;
    return BlockIds.dune;
  }
  switch (biome) {
    case 'ocean':
      return height > SEA_LEVEL - 7 ? BlockIds.dune : hash2(x, z, seed + 211) > 0.5 ? BlockIds.gravel : BlockIds.stone;
    case 'shore':
      return BlockIds.dune;
    case 'desert':
      return BlockIds.dune;
    case 'snow':
      // Pine wood floor: dark needle litter, not snow. Snow belongs on the cold
      // high ground above it, or the wood reads as a white field.
      return height > 46 ? BlockIds.snowgrass : BlockIds.loam;
    case 'mountain':
      return height > 48 ? BlockIds.snow : hash2(x, z, seed + 212) > 0.85 ? BlockIds.gravel : BlockIds.stone;
    case 'peak':
      return BlockIds.snow;
    default:
      return BlockIds.meadow;
  }
}

function subBlock(biome: Biome): number {
  switch (biome) {
    case 'desert':
    case 'shore':
      return BlockIds.sandstone;
    case 'snow':
      return BlockIds.loam;
    case 'mountain':
    case 'peak':
      return BlockIds.stone;
    default:
      return BlockIds.loam;
  }
}

export function generateChunk(seed: number, cx: number, cy: number, cz: number): ChunkData {
  const chunk = createChunkData(cx, cy, cz);
  // The row behind this one, so a step along Z is seen as well as along X.
  const previousRow = new Int16Array(CHUNK_SIZE).fill(-1);

  for (let localZ = 0; localZ < CHUNK_SIZE; localZ += 1) {
    let previousHeight = -1;
    for (let localX = 0; localX < CHUNK_SIZE; localX += 1) {
      const worldX = cx * CHUNK_SIZE + localX;
      const worldZ = cz * CHUNK_SIZE + localZ;
      const columnStart = mark();
      const sample = sampleTerrain(seed, worldX, worldZ);
      const height = sample.height;
      const behind = previousRow[localX];
      previousRow[localX] = height;
      const stepX = previousHeight < 0 ? 0 : Math.abs(height - previousHeight);
      const stepZ = behind < 0 ? 0 : Math.abs(height - behind);
      const slope = Math.max(stepX, stepZ);
      previousHeight = height;
      // A steep face is exposed rock: no grass and no dirt on a wall.
      const face = slope >= 3;
      const top = face ? rockBlock(height, seed, worldX, worldZ) : topBlock(sample.biome, height, seed, worldX, worldZ, slope);
      const sub = face ? BlockIds.stone : subBlock(sample.biome);
      const ravine = isRavine(seed, worldX, worldZ) && height > SEA_LEVEL + 2;
      addStage('height', columnStart);

      const buildStart = mark();
      for (let y = 0; y <= height; y += 1) {
        let block: number;
        if (y === 0) block = BlockIds.deeprock;
        else if (y <= 3) block = BlockIds.basalt;
        else if (y === height) block = top;
        else if (y >= height - 3) block = sample.biome === 'ocean' ? BlockIds.stone : sub;
        else block = BlockIds.stone;

        if (block === BlockIds.stone && y < height - 3) {
          // One salt per ore. A shared hash let coal eat the whole high tail,
          // so iron and gold could not appear at the same depth.
          if (y < 34 && hash3(worldX, y, worldZ, seed + 401) > 0.9996) block = BlockIds.coal;
          else if (y < 26 && hash3(worldX, y, worldZ, seed + 409) > 0.9992) block = BlockIds.ferrite;
          else if (y < 18 && hash3(worldX, y, worldZ, seed + 419) > 0.9998) block = BlockIds.emberore;
        }

        if (y > 3 && y < height - 2) {
          const cutRavine = ravine && y > height - 22 && caveGateAllows(seed, worldX, y, worldZ);
          const carve = cutRavine || isCave(seed, worldX, y, worldZ);
          if (carve) block = BlockIds.air;
        }
        if (block === BlockIds.air && y <= 5) block = BlockIds.lava;

        setLocalBlock(chunk, localX, y, localZ, block);
      }

      for (let y = height + 1; y <= SEA_LEVEL; y += 1) {
        setLocalBlock(chunk, localX, y, localZ, BlockIds.brine);
      }
      addStage('build', buildStart);
      if (benchEnabled()) {
        // Second pass over the same blocks: the cave cost on its own.
        const caveStart = mark();
        for (let y = 4; y < height - 2; y += 1) isCave(seed, worldX, y, worldZ);
        addStage('caves', caveStart);
        recordColumn(worldX, worldZ, mark() - columnStart);
      }
    }
  }

  // Structures first, then trees, then flowers. Nothing is cut away after it
  // is placed, so a structure can never leave half a tree behind. Trees stay
  // clear of every site footprint instead.
  const structureQuery: StructureTerrainQuery = { sample: (x, z) => sampleTerrain(seed, x, z) };
  const structureStart = mark();
  writeStructures(chunk, seed, structureQuery);
  // A structure block can be left hanging when the ground under it moves.
  dropLooseBlocks(chunk, structureQuery);
  addStage('structures', structureStart);
  const treeStart = mark();
  addTrees(chunk, seed, (x, z) => siteCoversPoint(seed, structureQuery, x, z, 5));
  addStage('trees', treeStart);
  addBoulders(chunk, seed);
  const flowerStart = mark();

  // Flowers and grass clumps on open meadow and cherry ground. Each one sits
  // on solid turf with clear air above, so none can hang in the air.
  for (let localZ = 0; localZ < CHUNK_SIZE; localZ += 1) {
    for (let localX = 0; localX < CHUNK_SIZE; localX += 1) {
      const worldX = cx * CHUNK_SIZE + localX;
      const worldZ = cz * CHUNK_SIZE + localZ;
      const sample = sampleTerrain(seed, worldX, worldZ);
      if (sample.biome !== 'meadow' && sample.biome !== 'cherry' && sample.biome !== 'forest') continue;
      const top = getLocalBlock(chunk, localX, sample.height, localZ);
      if (top !== BlockIds.meadow) continue;
      if (getLocalBlock(chunk, localX, sample.height + 1, localZ) !== BlockIds.air) continue;
      if (getLocalBlock(chunk, localX, sample.height + 2, localZ) !== BlockIds.air) continue;
      if (hash2(worldX, worldZ, seed + 411) > 0.08) continue;
      setLocalBlock(chunk, localX, sample.height + 1, localZ, BlockIds.wildflowers);
    }
  }

  addStage('vegetation', flowerStart);
  recomputeHeightmap(chunk);
  return chunk;
}
