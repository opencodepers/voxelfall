/**
 * Terrain column builder: height, blocks, ores, caves and water for one column.
 */

import { BlockIds, SEA_LEVEL } from './blocks';
import { CHUNK_SIZE, CHUNK_HEIGHT } from './chunk-constants';
import { isCave, caveGateAllows } from './caves';
import { hash3 } from './noise';
import { isRavine } from './ravine';
import { rockBlock, subBlock, topBlock } from './terrain-blocks';
import { sampleTerrain } from './worldgen';
import { addStage, benchEnabled, mark, recordColumn } from './bench';
import { setLocalBlock } from './chunk-data';
import type { ChunkData } from './chunk-types';

export function buildColumn(
  chunk: ChunkData,
  seed: number,
  cx: number,
  cz: number,
  localX: number,
  localZ: number,
  previousRow: Int16Array,
  previousHeight: number,
): number {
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
    const caveStart = mark();
    for (let y = 4; y < height - 2; y += 1) isCave(seed, worldX, y, worldZ);
    addStage('caves', caveStart);
    recordColumn(worldX, worldZ, mark() - columnStart);
  }
  return previousHeight;
}
