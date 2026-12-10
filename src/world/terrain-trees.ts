/**
 * Tree shapes and placement inside a chunk.
 */

import { CHUNK_HEIGHT, CHUNK_SIZE, type BlockId, type ChunkData } from '../contracts';
import { BlockIds } from './blocks';
import { getLocalBlock, setLocalBlock } from './chunk';
import { hash2, hash3 } from './terrain-noise';
import { sampleTerrain } from './terrain-height';
import { chainHas, pruneToTrunk, pruneUnsupported } from './terrain-tree-prune';

export type TreeKind = 'oak' | 'birch' | 'pine' | 'cherry' | 'cactus';

export interface TreeBlock {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly id: BlockId;
}

export function place(
  chunk: ChunkData,
  worldX: number,
  worldY: number,
  worldZ: number,
  id: BlockId,
  onlyAir: boolean,
): void {
  const localX = worldX - chunk.cx * CHUNK_SIZE;
  const localZ = worldZ - chunk.cz * CHUNK_SIZE;
  if (localX < 0 || localX >= CHUNK_SIZE || localZ < 0 || localZ >= CHUNK_SIZE) return;
  if (worldY < 0 || worldY >= CHUNK_HEIGHT) return;
  if (onlyAir && getLocalBlock(chunk, localX, worldY, localZ) !== BlockIds.air) return;
  setLocalBlock(chunk, localX, worldY, localZ, id);
}

const TREE_LOG: Record<Exclude<TreeKind, 'cactus'>, BlockId> = {
  oak: BlockIds.timber,
  birch: BlockIds.timber,
  pine: BlockIds.timber,
  cherry: BlockIds.cherrylog,
};

const TREE_LEAF: Record<Exclude<TreeKind, 'cactus'>, BlockId> = {
  oak: BlockIds.canopy,
  birch: BlockIds.canopy,
  pine: BlockIds.canopy,
  cherry: BlockIds.cherryleaves,
};

interface TreeShape {
  readonly trunk: number;
  /** Canopy horizontal radius. */
  readonly radius: number;
  /** Canopy height, so the blob is round rather than a flat plate. */
  readonly height: number;
  /** Where the canopy starts, as a fraction of the trunk length. */
  readonly skirt: number;
  /** 1 = round blob, 0 = cone (pine). */
  readonly roundness: number;
}

function treeShape(kind: Exclude<TreeKind, 'cactus'>, variance: number): TreeShape {
  switch (kind) {
    case 'birch':
      return { trunk: 6 + Math.floor(variance * 2), radius: 2.0, height: 3.8, skirt: 0.42, roundness: 1 };
    case 'pine':
      return { trunk: 8 + Math.floor(variance * 3), radius: 2.4, height: 6.4, skirt: 0.2, roundness: 0 };
    case 'cherry':
      return { trunk: 4 + Math.floor(variance * 2), radius: 3.0, height: 3.6, skirt: 0.4, roundness: 1 };
    default:
      return { trunk: 5 + Math.floor(variance * 3), radius: 2.4, height: 4.0, skirt: 0.45, roundness: 1 };
  }
}

/** Builds the block list for one tree, already pruned so nothing floats. */
export function planTree(
  seed: number,
  originX: number,
  groundY: number,
  originZ: number,
  kind: TreeKind,
): TreeBlock[] {
  const cells = new Map<string, BlockId>();
  const keyOf = (x: number, y: number, z: number): string => `${x},${y},${z}`;
  const set = (x: number, y: number, z: number, id: BlockId): void => {
    cells.set(keyOf(x, y, z), id);
  };
  const variance = hash2(originX, originZ, seed + 321);

  if (kind === 'cactus') {
    const height = 2 + Math.floor(variance * 3);
    for (let dy = 1; dy <= height; dy += 1) set(originX, groundY + dy, originZ, BlockIds.cactus);
    return [...cells].map(([key, id]) => {
      const [x, y, z] = key.split(',').map(Number) as [number, number, number];
      return { x, y, z, id };
    });
  }

  const log = TREE_LOG[kind];
  const leaf = TREE_LEAF[kind];
  const shape = treeShape(kind, variance);
  const canopyBottom = groundY + Math.max(2, Math.round(shape.trunk * shape.skirt));
  const canopyTop = canopyBottom + shape.height;
  // The trunk always ends inside the canopy, never poking out of the top.
  const trunkTop = Math.min(groundY + shape.trunk, canopyTop - 2);

  for (let dy = 1; dy <= trunkTop - groundY; dy += 1) set(originX, groundY + dy, originZ, log);

  // Solid canopy volume. Every cell inside the shape is filled, so no leaf is
  // isolated and the top of the trunk is always buried in leaves.
  const centreY = (canopyBottom + canopyTop) / 2;
  const rx = shape.radius;
  const ry = shape.height * 0.5;
  const reach = Math.ceil(Math.max(rx, ry + Math.abs(centreY - trunkTop))) + 1;
  for (let dy = -reach; dy <= reach; dy += 1) {
    const y = Math.round(centreY) + dy;
    if (y <= groundY + 1) continue;
    for (let dx = -Math.ceil(rx); dx <= Math.ceil(rx); dx += 1) {
      for (let dz = -Math.ceil(rx); dz <= Math.ceil(rx); dz += 1) {
        const horizontal = Math.hypot(dx, dz) / rx;
        let vertical: number;
        if (shape.roundness >= 1) {
          vertical = Math.abs(y - centreY) / ry;
        } else {
          // Pine: a cone that narrows toward the top, with a full skirt.
          const t = Math.max(0, Math.min(1, 1 - (y - (centreY - ry)) / (2 * ry)));
          vertical = horizontal > t ? 2 : 0;
        }
        if (horizontal * horizontal + vertical * vertical > 1.02) continue;
        if (chainHas(cells, originX + dx, y, originZ + dz)) continue;
        set(originX + dx, y, originZ + dz, leaf);
      }
    }
  }

  // Cherry trees droop: pull the skirt one block down where it still touches.
  if (kind === 'cherry') {
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        if (dx === 0 && dz === 0) continue;
        const y = Math.round(centreY - ry);
        if (chainHas(cells, originX + dx, y, originZ + dz)) continue;
        set(originX + dx, y, originZ + dz, leaf);
      }
    }
  }

  // Roots: a bark block in the ground under the trunk and two bark pads on the
  // flat ground beside it, so the tree meets the terrain instead of hovering.
  set(originX, groundY, originZ, log);
  for (const [dx, dz] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    if (hash3(originX + dx, groundY, originZ + dz, seed + 333) < 0.55) continue;
    const neighbour = sampleTerrain(seed, originX + dx, originZ + dz).height;
    if (neighbour < groundY - 1 || neighbour > groundY) continue;
    set(originX + dx, groundY, originZ + dz, log);
  }

  // Keep only what the trunk can reach, and drop leaf tips that hang from a
  // single neighbour: nothing in the tree may float.
  let kept = pruneToTrunk(cells, log, originX, originZ);
  for (let pass = 0; pass < 4; pass += 1) {
    const next = pruneUnsupported(kept);
    if (next.size === kept.size) break;
    kept = pruneToTrunk(next, log, originX, originZ);
  }
  return [...kept].map(([key, id]) => {
    const [x, y, z] = key.split(',').map(Number) as [number, number, number];
    return { x, y, z, id };
  });
}

export function writeTree(chunk: ChunkData, seed: number, originX: number, groundY: number, originZ: number, kind: TreeKind): void {
  for (const block of planTree(seed, originX, groundY, originZ, kind)) {
    // Leaves only fill air; bark may take the turf block so the root is sunk in.
    const leaf = block.id === BlockIds.canopy || block.id === BlockIds.cherryleaves;
    place(chunk, block.x, block.y, block.z, block.id, leaf);
  }
}
