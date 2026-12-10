import {
  CHUNK_HEIGHT,
  CHUNK_SIZE,
  CHUNK_VOLUME,
  chunkIndex,
  type BlockId,
  type ChunkData,
} from '../contracts';

export function createChunkData(cx: number, cy: number, cz: number): ChunkData {
  return {
    cx,
    cy,
    cz,
    blocks: new Uint16Array(CHUNK_VOLUME),
    heightmap: new Uint8Array(CHUNK_SIZE * CHUNK_SIZE),
    revision: 0,
  };
}

export function getLocalBlock(chunk: ChunkData, x: number, y: number, z: number): BlockId {
  if (x < 0 || y < 0 || z < 0 || x >= CHUNK_SIZE || y >= CHUNK_HEIGHT || z >= CHUNK_SIZE) return 0;
  return chunk.blocks[chunkIndex(x, y, z)] ?? 0;
}

export function setLocalBlock(
  chunk: ChunkData,
  x: number,
  y: number,
  z: number,
  blockId: BlockId,
): void {
  if (x < 0 || y < 0 || z < 0 || x >= CHUNK_SIZE || y >= CHUNK_HEIGHT || z >= CHUNK_SIZE) return;
  chunk.blocks[chunkIndex(x, y, z)] = blockId;
  chunk.revision += 1;
}

/** Rebuild the per-column top solid height after a batch of edits. */
export function recomputeHeightmap(chunk: ChunkData): void {
  for (let z = 0; z < CHUNK_SIZE; z += 1) {
    for (let x = 0; x < CHUNK_SIZE; x += 1) {
      let top = 0;
      for (let y = CHUNK_HEIGHT - 1; y >= 0; y -= 1) {
        if ((chunk.blocks[chunkIndex(x, y, z)] ?? 0) !== 0) {
          top = y + 1;
          break;
        }
      }
      chunk.heightmap[x + z * CHUNK_SIZE] = top;
    }
  }
}
