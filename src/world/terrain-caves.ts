/**
 * Cave and ravine carving fields.
 *
 * Tunnels are two intersecting noise bands, so they run two to four blocks wide
 * and join where the bands cross. Rooms are blobs on a third field. The gates
 * keep the ground under the spawn, the village and every water channel solid:
 * a cave there would drop the village or drain a river.
 */

import { sampleTerrain } from './terrain-height';
import { fbm2, value3 } from './terrain-noise';
import { findSpawn } from './terrain-spawn';

/** Band half-width: 0.075 gives two to four blocks across, depending on slope. */
const TUNNEL = 0.075;

interface Gate {
  x: number;
  z: number;
  floor: number;
}

const gates = new Map<number, Gate>();

function gateFor(seed: number): Gate {
  let gate = gates.get(seed);
  if (!gate) {
    const spawn = findSpawn(seed);
    gate = { x: spawn.x, z: spawn.z, floor: spawn.y };
    gates.set(seed, gate);
  }
  return gate;
}

/** True where a cave would be too close to water, so the channel stays sealed. */
function nearWater(seed: number, x: number, z: number): boolean {
  if (sampleTerrain(seed, x, z).river > 0.25) return true;
  return (
    sampleTerrain(seed, x + 6, z).river > 0.25 ||
    sampleTerrain(seed, x - 6, z).river > 0.25 ||
    sampleTerrain(seed, x, z + 6).river > 0.25 ||
    sampleTerrain(seed, x, z - 6).river > 0.25
  );
}

export function isCave(seed: number, x: number, y: number, z: number): boolean {
  if (y < 3) return false;

  const gate = gateFor(seed);
  const dx = x - gate.x;
  const dz = z - gate.z;
  const nearSpawn = dx * dx + dz * dz < 60 * 60;
  // The village sits around the spawn: keep its ground thick.
  if (nearSpawn && y > gate.floor - 4) return false;
  if (nearWater(seed, x, z)) return false;

  const n1 = value3(x * 0.043, y * 0.065, z * 0.043, seed + 201);
  const n2 = value3(x * 0.043, y * 0.065, z * 0.043, seed + 211);
  const tunnel = Math.abs(n1 - 0.5) < TUNNEL && Math.abs(n2 - 0.5) < TUNNEL;
  if (tunnel) return true;

  // Rooms: wide blobs low down, where tunnels meet and the floor can be walked.
  if (y < 26 && y > 8) return value3(x * 0.028, y * 0.05, z * 0.028, seed + 221) > 0.78;
  return false;
}

export function isRavine(seed: number, x: number, z: number): boolean {
  const field = Math.abs(fbm2(x * 0.0032, z * 0.0032, seed + 301, 2) - 0.5);
  return field < 0.0035;
}
