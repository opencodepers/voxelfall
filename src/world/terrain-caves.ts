/**
 * Cave and ravine carving fields.
 *
 * Tunnels are two intersecting noise bands, so they run two to four blocks wide
 * and join where the bands cross. Rooms are blobs on a third field. The gates
 * keep the ground under the spawn, the village and every water channel solid,
 * and the mouths are rare, so the surface is not pockmarked.
 */

import { sampleTerrain } from './terrain-height';
import { fbm2, value3 } from './terrain-noise';
import { findSpawn } from './terrain-spawn';

/** Band half-width: 0.075 gives two to four blocks across, depending on slope. */
const TUNNEL = 0.095;
/** At most this many mouths a world. */
const MOUTH_MAX = 60;
/** Mouths are at least this many blocks apart. */
const MOUTH_STEP = 20;

interface Gate {
  x: number;
  z: number;
  floor: number;
}

const gates = new Map<number, Gate>();
const mouths = new Map<number, Set<string>>();

function gateFor(seed: number): Gate {
  let gate = gates.get(seed);
  if (!gate) {
    const spawn = findSpawn(seed);
    gate = { x: spawn.x, z: spawn.z, floor: spawn.y };
    gates.set(seed, gate);
  }
  return gate;
}

/** Column answers, so one column costs five terrain samples once, not per block. */
const waterColumns = new Map<string, boolean>();

/** True where a cave would be too close to water, so the channel stays sealed. */
function nearWater(seed: number, x: number, z: number): boolean {
  const key = `${seed}:${x}:${z}`;
  const cached = waterColumns.get(key);
  if (cached !== undefined) return cached;
  const answer = nearWaterUncached(seed, x, z);
  if (waterColumns.size > 40000) waterColumns.clear();
  waterColumns.set(key, answer);
  return answer;
}

function nearWaterUncached(seed: number, x: number, z: number): boolean {
  if (sampleTerrain(seed, x, z).river > 0.25) return true;
  return (
    sampleTerrain(seed, x + 6, z).river > 0.25 ||
    sampleTerrain(seed, x - 6, z).river > 0.25 ||
    sampleTerrain(seed, x, z + 6).river > 0.25 ||
    sampleTerrain(seed, x, z - 6).river > 0.25
  );
}

/**
 * A surface mouth is rare and on a steep hillside only: sixty a world at most,
 * one per twenty-block cell, so a player can find one by walking but the hill
 * does not fill with holes.
 */
export function caveMouthAllowed(seed: number, x: number, z: number, slope: number): boolean {
  if (slope < 2) return false;
  let cells = mouths.get(seed);
  if (!cells) {
    cells = new Set<string>();
    mouths.set(seed, cells);
  }
  const cell = `${Math.floor(x / MOUTH_STEP)},${Math.floor(z / MOUTH_STEP)}`;
  if (cells.has(cell)) return true;
  if (cells.size >= MOUTH_MAX) return false;
  cells.add(cell);
  return true;
}

/**
 * True where the ground must stay solid: the spawn skin and village ground,
 * and the ground at and near every water channel. Ravines use this gate too.
 */
export function caveGateAllows(seed: number, x: number, y: number, z: number): boolean {
  const gate = gateFor(seed);
  const dx = x - gate.x;
  const dz = z - gate.z;
  // The whole village box stays solid, at every depth: no cave may open under
  // the plaza, the houses or the roads. A box, not a circle, so the corners are
  // covered too.
  if (Math.abs(dx) <= 30 && Math.abs(dz) <= 30) return false;
  if (dx * dx + dz * dz < 60 * 60 && y > gate.floor - 4) return false;
  return !nearWater(seed, x, z);
}

export function isCave(seed: number, x: number, y: number, z: number): boolean {
  if (y < 3) return false;
  if (!caveGateAllows(seed, x, y, z)) return false;

  const n1 = value3(x * 0.043, y * 0.065, z * 0.043, seed + 201);
  const n2 = value3(x * 0.043, y * 0.065, z * 0.043, seed + 211);
  const tunnel = Math.abs(n1 - 0.5) < TUNNEL && Math.abs(n2 - 0.5) < TUNNEL;
  if (tunnel) return true;

  // Rooms: wide blobs low down, where tunnels meet and the floor can be walked.
  if (y < 26 && y > 8) return value3(x * 0.028, y * 0.05, z * 0.028, seed + 221) > 0.72;
  return false;
}

export function isRavine(seed: number, x: number, z: number): boolean {
  const field = Math.abs(fbm2(x * 0.0032, z * 0.0032, seed + 301, 2) - 0.5);
  return field < 0.0035;
}
