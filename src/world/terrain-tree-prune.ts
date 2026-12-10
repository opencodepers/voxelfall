/**
 * Tree pruning: drop leaves that hang in the air and keep only what the trunk
 * can reach, so no tree block floats.
 */

import type { BlockId } from '../contracts';

export function chainHas(cells: Map<string, BlockId>, x: number, y: number, z: number): boolean {
  return cells.has(`${x},${y},${z}`);
}

/**
 * Drops leaves with no block under them and no block beside them. A leaf that
 * hangs from one neighbour above reads as a floating sprite in game.
 */
export function pruneUnsupported(cells: Map<string, BlockId>): Map<string, BlockId> {
  const result = new Map(cells);
  for (const [key] of cells) {
    const [x, y, z] = key.split(',').map(Number) as [number, number, number];
    const supportedBy = [
      `${x},${y - 1},${z}`,
      `${x + 1},${y},${z}`,
      `${x - 1},${y},${z}`,
      `${x},${y},${z + 1}`,
      `${x},${y},${z - 1}`,
    ].some((neighbour) => cells.has(neighbour));
    if (!supportedBy) result.delete(key);
  }
  return result;
}

/** Flood fill from the lowest trunk block through face neighbours. */
export function pruneToTrunk(
  cells: Map<string, BlockId>,
  log: BlockId,
  originX: number,
  originZ: number,
): Map<string, BlockId> {
  const start = [...cells.entries()].find(([key, id]) => {
    const [x, , z] = key.split(',').map(Number) as [number, number, number];
    return id === log && x === originX && z === originZ;
  });
  if (!start) return cells;
  const kept = new Map<string, BlockId>();
  const queue = [start[0]];
  kept.set(start[0], start[1]);
  const offsets = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ] as const;
  while (queue.length > 0) {
    const key = queue.pop() as string;
    const [x, y, z] = key.split(',').map(Number) as [number, number, number];
    for (const [dx, dy, dz] of offsets) {
      const nextKey = `${x + dx},${y + dy},${z + dz}`;
      if (kept.has(nextKey)) continue;
      const id = cells.get(nextKey);
      if (id === undefined) continue;
      kept.set(nextKey, id);
      queue.push(nextKey);
    }
  }
  return kept;
}
