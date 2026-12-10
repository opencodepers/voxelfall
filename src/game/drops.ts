/**
 * Dropped item entities. They fall, bob, spin and are picked up by the player.
 * The manager is plain data; the renderer draws the cubes from render states.
 */

import type { EntityRenderState, ItemId, Vec3 } from '../contracts';
import type { InventoryModel } from './items';
import { itemName } from './items';

export interface DropWorld {
  getBlock(x: number, y: number, z: number): number;
  surfaceY(x: number, z: number): number;
  isChunkLoaded?(x: number, z: number): boolean;
}

interface Drop {
  id: number;
  itemId: ItemId;
  count: number;
  position: Vec3;
  velocity: Vec3;
  age: number;
  phase: number;
}

const GRAVITY = 18;
const PICKUP_RADIUS = 1.7;
const LIFETIME = 180;

export class DropManager {
  private readonly drops: Drop[] = [];
  private nextId = 1;

  spawn(itemId: ItemId, count: number, position: Vec3): void {
    if (count <= 0) return;
    this.drops.push({
      id: this.nextId++,
      itemId,
      count,
      position: { x: position.x + 0.5, y: position.y + 0.35, z: position.z + 0.5 },
      velocity: { x: (Math.random() - 0.5) * 1.2, y: 2.2, z: (Math.random() - 0.5) * 1.2 },
      age: 0,
      phase: Math.random() * Math.PI * 2,
    });
  }

  update(dt: number, player: Vec3, world: DropWorld, inventory: InventoryModel): number {
    let picked = 0;
    for (let index = this.drops.length - 1; index >= 0; index -= 1) {
      const drop = this.drops[index];
      if (!drop) continue;
      drop.age += dt;
      drop.phase += dt * 2.4;
      drop.velocity.y -= GRAVITY * dt;
      drop.position.x += drop.velocity.x * dt;
      drop.position.y += drop.velocity.y * dt;
      drop.position.z += drop.velocity.z * dt;

      const ground = world.surfaceY(Math.floor(drop.position.x), Math.floor(drop.position.z)) + 1.02;
      if (drop.position.y <= ground) {
        drop.position.y = ground;
        drop.velocity.y = 0;
        drop.velocity.x *= 0.82;
        drop.velocity.z *= 0.82;
      }

      const dx = drop.position.x - player.x;
      const dy = drop.position.y - (player.y + 0.8);
      const dz = drop.position.z - player.z;
      if (dx * dx + dy * dy + dz * dz < PICKUP_RADIUS * PICKUP_RADIUS) {
        const left = inventory.add(drop.itemId, drop.count);
        const moved = drop.count - left;
        if (moved > 0) {
          picked += moved;
          drop.count = left;
          if (left <= 0) this.drops.splice(index, 1);
          continue;
        }
      }

      if (drop.age > LIFETIME) this.drops.splice(index, 1);
    }
    return picked;
  }

  getRenderStates(): EntityRenderState[] {
    return this.drops.map((drop) => ({
      id: drop.id,
      kind: 'drop',
      position: {
        x: drop.position.x,
        y: drop.position.y + Math.sin(drop.phase) * 0.08,
        z: drop.position.z,
      },
      yaw: drop.phase * 0.6,
      itemId: drop.itemId,
      count: drop.count,
    }));
  }

  get count(): number {
    return this.drops.length;
  }

  clear(): void {
    this.drops.length = 0;
  }

  describe(itemId: ItemId): string {
    return itemName(itemId);
  }
}
