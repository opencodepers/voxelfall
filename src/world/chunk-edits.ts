/**
 * Block access and player edits on a loaded set of chunk records.
 *
 * Edits are sparse and keyed by world coordinate; terrain regenerates from the
 * seed, so only a change a player made needs to be stored.
 */

import { CHUNK_HEIGHT, CHUNK_SIZE, chunkIndex, type BlockId } from '../contracts';
import { BlockIds } from './blocks';
import { keyOf, type ChunkRecord } from './chunk-stream';

export type Records = ReadonlyMap<string, ChunkRecord>;
export type EditMap = Map<string, BlockId>;

export function getBlockIn(records: Records, worldX: number, worldY: number, worldZ: number): BlockId {
  if (worldY < 0 || worldY >= CHUNK_HEIGHT) return 0;
  const cx = Math.floor(worldX / CHUNK_SIZE);
  const cz = Math.floor(worldZ / CHUNK_SIZE);
  const record = records.get(keyOf(cx, cz));
  if (!record?.data) return 0;
  const localX = worldX - cx * CHUNK_SIZE;
  const localZ = worldZ - cz * CHUNK_SIZE;
  return record.data.blocks[chunkIndex(localX, worldY, localZ)] ?? 0;
}

export function isLoadedIn(records: Records, worldX: number, worldZ: number): boolean {
  const cx = Math.floor(worldX / CHUNK_SIZE);
  const cz = Math.floor(worldZ / CHUNK_SIZE);
  return Boolean(records.get(keyOf(cx, cz))?.data);
}

/** Surface height of a column, or 0 when nothing is solid. */
export function surfaceIn(records: Records, worldX: number, worldZ: number): number {
  for (let y = CHUNK_HEIGHT - 1; y >= 0; y -= 1) {
    if (getBlockIn(records, worldX, y, worldZ) !== 0) return y;
  }
  return 0;
}

function neighbour(records: Records, set: Set<ChunkRecord>, cx: number, cz: number): void {
  const record = records.get(keyOf(cx, cz));
  if (record?.data) set.add(record);
}

export function setBlockIn(
  records: Records,
  edits: EditMap,
  worldX: number,
  worldY: number,
  worldZ: number,
  blockId: BlockId,
  remember = true,
): boolean {
  if (worldY < 1 || worldY >= CHUNK_HEIGHT) return false;
  const cx = Math.floor(worldX / CHUNK_SIZE);
  const cz = Math.floor(worldZ / CHUNK_SIZE);
  const record = records.get(keyOf(cx, cz));
  if (!record?.data) return false;
  const localX = worldX - cx * CHUNK_SIZE;
  const localZ = worldZ - cz * CHUNK_SIZE;
  const index = chunkIndex(localX, worldY, localZ);
  if ((record.data.blocks[index] ?? 0) === blockId) return false;
  record.data.blocks[index] = blockId;
  record.data.revision += 1;
  record.forceRelight = true;
  if (remember) edits.set(`${worldX},${worldY},${worldZ}`, blockId);

  // Light can travel up to 15 blocks, so an edit anywhere in a column can touch
  // a neighbour's border light. Relight and remesh all 8 neighbours.
  const dirty = new Set<ChunkRecord>([record]);
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dz = -1; dz <= 1; dz += 1) {
      if (dx === 0 && dz === 0) continue;
      neighbour(records, dirty, cx + dx, cz + dz);
    }
  }
  for (const dirtyRecord of dirty) {
    if (dirtyRecord.data) dirtyRecord.meshedRevision = -1;
    dirtyRecord.forceRelight = true;
  }
  return true;
}

/**
 * Clears a small area above the surface so the player never spawns inside a
 * tree. Wood and leaves are kept: removing only part of a tree would leave the
 * rest of its canopy hanging in the air. Built blocks are kept too, so a spawn
 * beside the village never wipes the campfire, the board or the well.
 */
export function clearSpawnIn(
  records: Records,
  edits: EditMap,
  worldX: number,
  worldZ: number,
  surfaceY: number,
  radius = 2,
  height = 4,
): void {
  const keep = new Set<number>([
    BlockIds.timber,
    BlockIds.cherrylog,
    BlockIds.canopy,
    BlockIds.cherryleaves,
    BlockIds.cactus,
    // Village life and houses: never clear a built block.
    BlockIds.planks,
    BlockIds.sandstone,
    BlockIds.glass,
    BlockIds.glowshard,
    BlockIds.torch,
    BlockIds.emberore,
    BlockIds.chest,
    BlockIds.craftingTable,
    BlockIds.bed,
    BlockIds.pillow,
    BlockIds.blanketRose,
    BlockIds.blanketSage,
    BlockIds.blanketAmber,
    BlockIds.rug,
    BlockIds.chain,
    BlockIds.chimney,
    BlockIds.pane,
    BlockIds.lantern,
    BlockIds.wheat,
  ]);
  for (let dx = -radius; dx <= radius; dx += 1) {
    for (let dz = -radius; dz <= radius; dz += 1) {
      for (let dy = 1; dy <= height; dy += 1) {
        const x = Math.floor(worldX + dx);
        const y = surfaceY + dy;
        const z = Math.floor(worldZ + dz);
        if (keep.has(getBlockIn(records, x, y, z))) continue;
        setBlockIn(records, edits, x, y, z, 0, false);
      }
    }
  }
}

/** Applies saved edits that fall inside one loaded chunk. */
export function applyEditsInChunk(records: Records, pending: EditMap, cx: number, cz: number): void {
  if (pending.size === 0) return;
  const record = records.get(keyOf(cx, cz));
  if (!record?.data) return;
  const minX = cx * CHUNK_SIZE;
  const minZ = cz * CHUNK_SIZE;
  for (const [key, blockId] of pending) {
    const parts = key.split(',');
    if (parts.length !== 3) continue;
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    const z = Number(parts[2]);
    if (x < minX || x >= minX + CHUNK_SIZE) continue;
    if (z < minZ || z >= minZ + CHUNK_SIZE) continue;
    if (y < 1 || y >= CHUNK_HEIGHT) continue;
    record.data.blocks[chunkIndex(x - minX, y, z - minZ)] = blockId;
    record.data.revision += 1;
    record.forceRelight = true;
    pending.delete(key);
  }
}
