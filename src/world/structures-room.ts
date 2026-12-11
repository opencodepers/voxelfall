/**
 * Room comfort for a village house: a flat two block wide bed with white
 * pillows at the head, a coloured blanket at the foot and a timber headboard,
 * plus a rug, a chest, a table with a lantern, a second torch and a hanging
 * chain with a light in the corner.
 *
 * The bed is one block high, so it reads as a bed from standing height, and
 * every piece stands on the floor, on the piece under it, or beside the wall.
 */

import type { ChunkData } from '../contracts';
import { BlockIds } from './blocks';
import { put } from './structures-build';
import { houseExtents } from './structures-house';
import type { HousePlan } from './structures-plans';

export function furnish(chunk: ChunkData, x: number, base: number, z: number, plan: HousePlan): void {
  const ext = houseExtents(plan);
  const back = plan.facing > 0 ? ext.minZ : ext.maxZ;
  const front = -back;
  const bedX = ext.minX + 1;
  const headZ = back + plan.facing;
  const midZ = back + plan.facing * 2;
  const footZ = back + plan.facing * 3;
  const sideX = ext.maxX - 1;

  // Pillow row, mattress row and blanket row, all on the floor.
  for (const dx of [bedX, bedX + 1]) {
    put(chunk, x + dx, base + 1, z + headZ, BlockIds.pillow);
    put(chunk, x + dx, base + 1, z + midZ, BlockIds.bed);
    put(chunk, x + dx, base + 1, z + footZ, plan.blanket);
    // Timber headboard in the wall behind the pillows.
    put(chunk, x + dx, base + 2, z + back, BlockIds.timber);
  }

  // A rug on the floor beyond the foot of the bed.
  for (const dx of [bedX, bedX + 1]) put(chunk, x + dx, base, z + footZ + plan.facing, BlockIds.rug);

  // Chest against the side wall, under the hanging chain and its light.
  put(chunk, x + sideX, base + 1, z + headZ, BlockIds.chest);
  put(chunk, x + sideX, base + 2, z + headZ, BlockIds.glowshard);
  put(chunk, x + sideX, base + 3, z + headZ, BlockIds.chain);

  // A small table by the door with a lantern on it.
  const tableZ = front - plan.facing;
  put(chunk, x + sideX, base + 1, z + tableZ, BlockIds.timber);
  put(chunk, x + sideX, base + 2, z + tableZ, BlockIds.torch);

  // A second torch on the floor by the door, so both halves of the room glow.
  put(chunk, x + bedX, base + 1, z + front - plan.facing, BlockIds.torch);
}
