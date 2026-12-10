/**
 * Cross-chunk sky and block light.
 *
 * Phase 3 computes a 3x3 chunk region around the chunk being meshed in one
 * padded volume. A 16-block margin is wider than the maximum 15-block light
 * travel, so a border cell has the same value whichever chunk asks for it.
 * Only the centre chunk's arrays are written back.
 */

import {
  CHUNK_HEIGHT,
  CHUNK_SIZE,
  chunkIndex,
  type BlockDefinition,
  type BlockId,
  type BlockRegistry,
  type ChunkData,
  type ChunkNeighbours,
} from '../contracts';

type Lookup = readonly (BlockDefinition | undefined)[];

const REGION = CHUNK_SIZE * 3;
const REGION_AREA = REGION * REGION;
const REGION_VOLUME = REGION_AREA * CHUNK_HEIGHT;
const REGION_BLOCKS = new Uint16Array(REGION_VOLUME);
const REGION_SKY = new Uint8Array(REGION_VOLUME);
const REGION_BLOCK = new Uint8Array(REGION_VOLUME);
const QUEUE = new Int32Array(REGION_VOLUME * 3);

function buildLookup(registry: BlockRegistry): Lookup {
  const lookup: (BlockDefinition | undefined)[] = [];
  for (const definition of registry.all()) lookup[definition.id] = definition;
  return lookup;
}

function attenuation(definition: BlockDefinition | undefined): number {
  if (!definition) return 1;
  if (definition.solid && !definition.transparent) return 15;
  if (definition.liquid) return 2;
  return 1;
}

function regionIndex(x: number, y: number, z: number): number {
  return x + z * REGION + y * REGION_AREA;
}

function copyChunk(targetX: number, targetZ: number, source: ChunkData | undefined): void {
  if (!source) return;
  const baseX = (targetX + 1) * CHUNK_SIZE;
  const baseZ = (targetZ + 1) * CHUNK_SIZE;
  for (let y = 0; y < CHUNK_HEIGHT; y += 1) {
    for (let z = 0; z < CHUNK_SIZE; z += 1) {
      const from = chunkIndex(0, y, z);
      const to = regionIndex(baseX, y, baseZ + z);
      for (let x = 0; x < CHUNK_SIZE; x += 1) {
        REGION_BLOCKS[to + x] = source.blocks[from + x] ?? 0;
      }
    }
  }
}

function spread(
  light: Uint8Array,
  lookup: Lookup,
  queue: Int32Array,
): void {
  let head = 0;
  let tail = 0;
  for (let index = 0; index < REGION_VOLUME; index += 1) {
    if ((light[index] ?? 0) > 0) {
      queue[tail] = index;
      tail += 1;
    }
  }

  const strideY = REGION_AREA;
  while (head < tail) {
    const index = queue[head] ?? 0;
    head += 1;
    const value = light[index] ?? 0;
    if (value <= 1) continue;

    const x = index % REGION;
    const z = Math.floor(index / REGION) % REGION;
    const y = Math.floor(index / strideY);

    const push = (nx: number, ny: number, nz: number): void => {
      if (nx < 0 || ny < 0 || nz < 0 || nx >= REGION || ny >= CHUNK_HEIGHT || nz >= REGION) return;
      const next = nx + nz * REGION + ny * strideY;
      const id: BlockId = REGION_BLOCKS[next] ?? 0;
      const cost = attenuation(lookup[id]);
      if (cost >= 15) return;
      const candidate = value - cost;
      if (candidate <= (light[next] ?? 0)) return;
      light[next] = candidate;
      if (tail < queue.length) {
        queue[tail] = next;
        tail += 1;
      }
    };

    push(x + 1, y, z);
    push(x - 1, y, z);
    push(x, y + 1, z);
    push(x, y - 1, z);
    push(x, y, z + 1);
    push(x, y, z - 1);
  }
}

/**
 * Recompute the centre chunk's light from the chunk itself and all available
 * neighbours. Diagonals matter for corner light and cave mouths.
 */
export function computeChunkLight(
  chunk: ChunkData,
  registry: BlockRegistry,
  neighbours: ChunkNeighbours = {},
): void {
  const lookup = buildLookup(registry);
  REGION_BLOCKS.fill(0);

  copyChunk(0, 0, chunk);
  copyChunk(1, 0, neighbours.east);
  copyChunk(-1, 0, neighbours.west);
  copyChunk(0, -1, neighbours.north);
  copyChunk(0, 1, neighbours.south);
  copyChunk(1, -1, neighbours.northEast);
  copyChunk(-1, -1, neighbours.northWest);
  copyChunk(1, 1, neighbours.southEast);
  copyChunk(-1, 1, neighbours.southWest);

  REGION_SKY.fill(0);
  REGION_BLOCK.fill(0);

  // Seed sky from the top of every column in the padded region.
  for (let z = 0; z < REGION; z += 1) {
    for (let x = 0; x < REGION; x += 1) {
      let value = 15;
      for (let y = CHUNK_HEIGHT - 1; y >= 0; y -= 1) {
        const index = regionIndex(x, y, z);
        const definition = lookup[REGION_BLOCKS[index] ?? 0];
        const cost = attenuation(definition);
        if (cost >= 15) value = 0;
        else if (value > 0) value = Math.max(0, value - (cost - 1));
        REGION_SKY[index] = value;
      }
    }
  }
  spread(REGION_SKY, lookup, QUEUE);

  let seeds = 0;
  for (let y = 0; y < CHUNK_HEIGHT; y += 1) {
    for (let z = 0; z < REGION; z += 1) {
      for (let x = 0; x < REGION; x += 1) {
        const index = regionIndex(x, y, z);
        const emission = lookup[REGION_BLOCKS[index] ?? 0]?.light ?? 0;
        if (emission > 0) {
          REGION_BLOCK[index] = emission;
          seeds += 1;
        }
      }
    }
  }
  if (seeds > 0) spread(REGION_BLOCK, lookup, QUEUE);

  const sky = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
  const block = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
  for (let y = 0; y < CHUNK_HEIGHT; y += 1) {
    for (let z = 0; z < CHUNK_SIZE; z += 1) {
      const to = chunkIndex(0, y, z);
      const from = regionIndex(CHUNK_SIZE, y, CHUNK_SIZE + z);
      for (let x = 0; x < CHUNK_SIZE; x += 1) {
        sky[to + x] = REGION_SKY[from + x] ?? 0;
        block[to + x] = REGION_BLOCK[from + x] ?? 0;
      }
    }
  }

  chunk.skyLight = sky;
  chunk.blockLight = block;
}
