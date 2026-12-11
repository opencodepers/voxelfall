/**
 * Chunk ring records and selection: which columns to generate and which to
 * mesh, nearest first. Pure bookkeeping, so the manager stays small.
 */

import type { ChunkData, ChunkHandle, ChunkNeighbours } from '../contracts';

export interface ChunkRecord {
  readonly cx: number;
  readonly cz: number;
  data: ChunkData | null;
  handle: ChunkHandle | null;
  generating: boolean;
  meshing: boolean;
  meshedRevision: number;
  forceRelight: boolean;
}

export function keyOf(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function createRecord(cx: number, cz: number): ChunkRecord {
  return {
    cx,
    cz,
    data: null,
    handle: null,
    generating: false,
    meshing: false,
    meshedRevision: -1,
    forceRelight: false,
  };
}

/** Chunks in a full ring at this radius, using the same test as the stream. */
export function countRing(radius: number): number {
  let total = 0;
  for (let dx = -radius; dx <= radius; dx += 1) {
    for (let dz = -radius; dz <= radius; dz += 1) {
      if (dx * dx + dz * dz <= radius * radius + radius) total += 1;
    }
  }
  return total;
}

export interface RingCell {
  cx: number;
  cz: number;
  distance: number;
}

/**
 * The whole ring as one list, nearest first. Built once, so the load phase can
 * hand out columns in a fixed order instead of rediscovering them each frame.
 */
export function ringCells(centerX: number, centerZ: number, radius: number): RingCell[] {
  const out: RingCell[] = [];
  for (let dx = -radius; dx <= radius; dx += 1) {
    for (let dz = -radius; dz <= radius; dz += 1) {
      if (dx * dx + dz * dz > radius * radius + radius) continue;
      out.push({ cx: centerX + dx, cz: centerZ + dz, distance: dx * dx + dz * dz });
    }
  }
  out.sort((a, b) => a.distance - b.distance);
  return out;
}

/** Columns inside the ring that have no data and no job running. */
export function generateCandidates(
  records: ReadonlyMap<string, ChunkRecord>,
  centerX: number,
  centerZ: number,
  radius: number,
): RingCell[] {
  const out: RingCell[] = [];
  for (let dx = -radius; dx <= radius; dx += 1) {
    for (let dz = -radius; dz <= radius; dz += 1) {
      if (dx * dx + dz * dz > radius * radius + radius) continue;
      const cx = centerX + dx;
      const cz = centerZ + dz;
      const record = records.get(keyOf(cx, cz));
      if (record?.data || record?.generating) continue;
      out.push({ cx, cz, distance: dx * dx + dz * dz });
    }
  }
  out.sort((a, b) => a.distance - b.distance);
  return out;
}

export interface MeshCell {
  record: ChunkRecord;
  distance: number;
}

/** Columns in the ring that are stale and have all four neighbours ready. */
export function meshCandidates(
  records: ReadonlyMap<string, ChunkRecord>,
  centerX: number,
  centerZ: number,
  radius: number,
  neighboursReady: (record: ChunkRecord) => boolean,
): MeshCell[] {
  const out: MeshCell[] = [];
  for (const record of records.values()) {
    if (!record.data || record.meshing) continue;
    const dx = record.cx - centerX;
    const dz = record.cz - centerZ;
    if (dx * dx + dz * dz > radius * radius + radius) continue;
    if (record.meshedRevision === record.data.revision && !record.forceRelight) continue;
    if (!neighboursReady(record)) continue;
    out.push({ record, distance: dx * dx + dz * dz });
  }
  out.sort((a, b) => a.distance - b.distance);
  return out;
}

/** True when all four edge neighbours have data, so a mesh can be built. */
export function readyWithNeighbours(records: ReadonlyMap<string, ChunkRecord>, record: ChunkRecord): boolean {
  return (
    Boolean(records.get(keyOf(record.cx - 1, record.cz))?.data) &&
    Boolean(records.get(keyOf(record.cx + 1, record.cz))?.data) &&
    Boolean(records.get(keyOf(record.cx, record.cz - 1))?.data) &&
    Boolean(records.get(keyOf(record.cx, record.cz + 1))?.data)
  );
}

/** The 3x3 neighbourhood of a column, for its mesh and its light borders. */
export function neighboursOf(
  records: ReadonlyMap<string, ChunkRecord>,
  record: ChunkRecord,
): ChunkNeighbours {
  const neighbours: ChunkNeighbours = {};
  const at = (cx: number, cz: number): ChunkData | undefined => records.get(keyOf(cx, cz))?.data ?? undefined;
  const east = at(record.cx + 1, record.cz);
  const west = at(record.cx - 1, record.cz);
  const north = at(record.cx, record.cz - 1);
  const south = at(record.cx, record.cz + 1);
  if (east) neighbours.east = east;
  if (west) neighbours.west = west;
  if (north) neighbours.north = north;
  if (south) neighbours.south = south;
  const northEast = at(record.cx + 1, record.cz - 1);
  const northWest = at(record.cx - 1, record.cz - 1);
  const southEast = at(record.cx + 1, record.cz + 1);
  const southWest = at(record.cx - 1, record.cz + 1);
  if (northEast) neighbours.northEast = northEast;
  if (northWest) neighbours.northWest = northWest;
  if (southEast) neighbours.southEast = southEast;
  if (southWest) neighbours.southWest = southWest;
  return neighbours;
}

/** Columns in the ring that are generated and meshed, for the load phase. */
export function countReady(
  records: ReadonlyMap<string, ChunkRecord>,
  centerX: number,
  centerZ: number,
  radius: number,
): number {
  let ready = 0;
  for (const record of records.values()) {
    if (!record.data || record.meshing) continue;
    const dx = record.cx - centerX;
    const dz = record.cz - centerZ;
    if (dx * dx + dz * dz > radius * radius + radius) continue;
    if (record.meshedRevision !== record.data.revision) continue;
    ready += 1;
  }
  return ready;
}
