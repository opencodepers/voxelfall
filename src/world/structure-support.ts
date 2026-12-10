/**
 * Structure support: drop any structure block left hanging after the terrain
 * under it moved. Runs after the structures are written, over the whole chunk
 * except the outermost column, which a neighbour chunk may be holding.
 */

import { CHUNK_HEIGHT, CHUNK_SIZE, type ChunkData } from '../contracts';
import { BlockIds } from './blocks';
import { getLocalBlock, setLocalBlock } from './chunk';
import type { StructureTerrainQuery } from './structures';

/** Ground holds anything at or below the surface; otherwise a face neighbour must. */
function held(chunk: ChunkData, x: number, y: number, z: number, ground: number): boolean {
  if (y <= ground) return true;
  if (getLocalBlock(chunk, x, y - 1, z) !== BlockIds.air) return true;
  return (
    getLocalBlock(chunk, x + 1, y, z) !== BlockIds.air ||
    getLocalBlock(chunk, x - 1, y, z) !== BlockIds.air ||
    getLocalBlock(chunk, x, y, z + 1) !== BlockIds.air ||
    getLocalBlock(chunk, x, y, z - 1) !== BlockIds.air
  );
}

/**
 * Drops loose blocks until nothing changes, so a chain of loose blocks falls
 * away together. A wall or roof that crosses a chunk edge keeps its blocks:
 * each one has a neighbour on its own side of the edge.
 */
export function dropLooseBlocks(chunk: ChunkData, query: StructureTerrainQuery): void {
  const originX = chunk.cx * CHUNK_SIZE;
  const originZ = chunk.cz * CHUNK_SIZE;
  for (let pass = 0; pass < 8; pass += 1) {
    let removed = 0;
    for (let z = 1; z < CHUNK_SIZE - 1; z += 1) {
      for (let x = 1; x < CHUNK_SIZE - 1; x += 1) {
        const ground = query.sample(originX + x, originZ + z).height;
        for (let y = 1; y < CHUNK_HEIGHT - 1; y += 1) {
          if (getLocalBlock(chunk, x, y, z) === BlockIds.air) continue;
          if (held(chunk, x, y, z, ground)) continue;
          setLocalBlock(chunk, x, y, z, BlockIds.air);
          removed += 1;
        }
      }
    }
    if (removed === 0) break;
  }
}
