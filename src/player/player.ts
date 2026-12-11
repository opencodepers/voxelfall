/**
 * First-person AABB player. No auto-step: a one-block ledge needs a jump.
 * Sprint, sneak edge-guard, swimming and double-tap creative flight are here.
 */

import type { BlockRegistry, CameraFrame, Vec3 } from '../contracts';
import { PlayerFeel } from './feel';

export interface PlayerWorld {
  getBlock(x: number, y: number, z: number): number;
  isChunkLoaded(worldX: number, worldZ: number): boolean;
}

export interface PlayerInput {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  jump: boolean;
  sprint: boolean;
  sneak: boolean;
}

const PLAYER_HALF_WIDTH = 0.3;
const PLAYER_HEIGHT = 1.8;
const EYE_HEIGHT = 1.62;
const GRAVITY = 26;
const WATER_GRAVITY = 5;
const JUMP_SPEED = 8.15;
const WALK_SPEED = 4.5;
const SPRINT_SPEED = 6.8;
const SNEAK_SPEED = 1.7;
const FLY_SPEED = 12;
const SWIM_SPEED = 3.2;

export class Player {
  readonly position: Vec3;
  readonly velocity: Vec3 = { x: 0, y: 0, z: 0 };
  yaw: number;
  pitch = 0;
  flying = false;
  sprinting = false;
  sneaking = false;
  inWater = false;
  onGround = false;
  readonly feel = new PlayerFeel();
  private coyote = 0;
  private fov: number;
  private readonly baseFov: number;
  private world: PlayerWorld;
  private registry: BlockRegistry;

  constructor(world: PlayerWorld, registry: BlockRegistry, spawn: Vec3, yaw = 0, fov = 70) {
    this.world = world;
    this.registry = registry;
    this.position = { ...spawn };
    this.yaw = yaw;
    this.baseFov = fov;
    this.fov = fov;
  }

  setWorld(world: PlayerWorld): void {
    this.world = world;
  }

  setFov(fov: number): void {
    this.fov = Math.max(50, Math.min(100, fov));
  }

  /** Creative flight toggle, driven by the app's double-tap detection. */
  toggleFly(): boolean {
    this.flying = !this.flying;
    this.velocity.y = 0;
    return this.flying;
  }

  respawn(spawn: Vec3, yaw = 0): void {
    this.position.x = spawn.x;
    this.position.y = spawn.y;
    this.position.z = spawn.z;
    this.velocity.x = 0;
    this.velocity.y = 0;
    this.velocity.z = 0;
    this.yaw = yaw;
    this.pitch = 0;
    this.flying = false;
    this.onGround = false;
  }

  update(dt: number, input: PlayerInput): void {
    if (!this.world.isChunkLoaded(this.position.x, this.position.z)) {
      return;
    }

    let remaining = Math.min(0.08, Math.max(0.0001, dt));
    while (remaining > 0) {
      const step = Math.min(1 / 60, remaining);
      this.step(step, input);
      remaining -= step;
    }
  }

  private step(dt: number, input: PlayerInput): void {
    this.inWater = this.isLiquidAt(this.position.x, this.position.y + 0.35, this.position.z) ||
      this.isLiquidAt(this.position.x, this.position.y + 1.1, this.position.z);

    const wasOnGround = this.onGround;
    if (wasOnGround) this.coyote = 0.12;
    else this.coyote = Math.max(0, this.coyote - dt);
    this.sneaking = input.sneak && !this.flying;
    this.sprinting = input.sprint && input.forward && !this.sneaking && !this.flying;

    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let wishX = 0;
    let wishZ = 0;
    if (input.forward) {
      wishX -= sin;
      wishZ -= cos;
    }
    if (input.back) {
      wishX += sin;
      wishZ += cos;
    }
    if (input.right) {
      wishX += cos;
      wishZ -= sin;
    }
    if (input.left) {
      wishX -= cos;
      wishZ += sin;
    }
    const wishLength = Math.hypot(wishX, wishZ);
    if (wishLength > 0) {
      wishX /= wishLength;
      wishZ /= wishLength;
    }

    let speed = WALK_SPEED;
    if (this.flying) speed = this.sprinting || input.sprint ? FLY_SPEED * 1.6 : FLY_SPEED;
    else if (this.inWater) speed = SWIM_SPEED;
    else if (this.sneaking) speed = SNEAK_SPEED;
    else if (this.sprinting) speed = SPRINT_SPEED;

    const acceleration = this.onGround || this.flying ? 42 : 14;
    const targetX = wishX * speed;
    const targetZ = wishZ * speed;
    this.velocity.x = approach(this.velocity.x, targetX, acceleration * dt);
    this.velocity.z = approach(this.velocity.z, targetZ, acceleration * dt);

    if (this.flying) {
      const vertical = input.jump ? 1 : input.sneak ? -1 : 0;
      this.velocity.y = approach(this.velocity.y, vertical * speed * 0.8, 50 * dt);
    } else if (this.inWater) {
      this.velocity.y -= WATER_GRAVITY * dt;
      this.velocity.y = Math.max(this.velocity.y, -4);
      if (input.jump) this.velocity.y = Math.max(this.velocity.y, 3.6);
    } else {
      this.velocity.y -= GRAVITY * dt;
      this.velocity.y = Math.max(this.velocity.y, -55);
      if (input.jump && (wasOnGround || this.coyote > 0)) {
        this.velocity.y = JUMP_SPEED;
        this.coyote = 0;
      }
    }

    this.onGround = false;

    if (this.sneaking && wasOnGround && (wishX !== 0 || wishZ !== 0)) {
      const nextX = this.position.x + this.velocity.x * dt;
      const nextZ = this.position.z + this.velocity.z * dt;
      if (!this.hasGround(nextX, nextZ)) {
        this.velocity.x = 0;
        this.velocity.z = 0;
      }
    }

    this.moveHorizontal('x', this.velocity.x * dt);
    this.moveHorizontal('z', this.velocity.z * dt);
    this.moveVertical(this.velocity.y * dt);

    if (!this.flying) {
      this.onGround = this.isSolidAt(this.position.x, this.position.y - 0.08, this.position.z);
    }

    const targetFov = this.baseFov + (this.sprinting ? 6 : 0) + (this.flying ? 2 : 0);
    this.fov += (targetFov - this.fov) * Math.min(1, dt * 8);
  }

  camera(): CameraFrame {
    const view = this.feel.view();
    const eye = this.position.y + (this.sneaking ? EYE_HEIGHT - 0.30 : EYE_HEIGHT) - view.dip;
    const bob = this.onGround && !this.flying ? view.bob : 0;
    const sway = this.onGround && !this.flying ? view.sway : 0;
    const cos = Math.cos(this.yaw);
    const sin = Math.sin(this.yaw);
    const pitch = this.pitch;
    const direction: Vec3 = {
      x: -sin * Math.cos(pitch),
      y: Math.sin(pitch),
      z: -cos * Math.cos(pitch),
    };
    const position: Vec3 = {
      x: this.position.x + cos * sway,
      y: eye + bob,
      z: this.position.z - sin * sway,
    };
    return {
      position,
      target: { x: position.x + direction.x, y: position.y + direction.y, z: position.z + direction.z },
      fov: this.fov,
      near: 0.08,
      far: 420,
    };
  }

  eyePosition(): Vec3 {
    return {
      x: this.position.x,
      y: this.position.y + (this.sneaking ? EYE_HEIGHT - 0.30 : EYE_HEIGHT),
      z: this.position.z,
    };
  }

  lookDirection(): Vec3 {
    const cos = Math.cos(this.pitch);
    return {
      x: -Math.sin(this.yaw) * cos,
      y: Math.sin(this.pitch),
      z: -Math.cos(this.yaw) * cos,
    };
  }

  isSolidAt(x: number, y: number, z: number): boolean {
    if (y < 0) return true;
    const definition = this.registry.get(this.world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)));
    return Boolean(definition?.solid);
  }

  isLiquidAt(x: number, y: number, z: number): boolean {
    const definition = this.registry.get(this.world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)));
    return Boolean(definition?.liquid);
  }

  aabb(): { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number } {
    return {
      minX: this.position.x - PLAYER_HALF_WIDTH,
      maxX: this.position.x + PLAYER_HALF_WIDTH,
      minY: this.position.y,
      maxY: this.position.y + PLAYER_HEIGHT,
      minZ: this.position.z - PLAYER_HALF_WIDTH,
      maxZ: this.position.z + PLAYER_HALF_WIDTH,
    };
  }

  private hasGround(x: number, z: number): boolean {
    const y = this.position.y - 0.08;
    return (
      this.isSolidAt(x - PLAYER_HALF_WIDTH, y, z - PLAYER_HALF_WIDTH) &&
      this.isSolidAt(x + PLAYER_HALF_WIDTH, y, z - PLAYER_HALF_WIDTH) &&
      this.isSolidAt(x - PLAYER_HALF_WIDTH, y, z + PLAYER_HALF_WIDTH) &&
      this.isSolidAt(x + PLAYER_HALF_WIDTH, y, z + PLAYER_HALF_WIDTH)
    );
  }

  private moveHorizontal(axis: 'x' | 'z', delta: number): void {
    if (delta === 0) return;
    this.position[axis] += delta;
    const box = this.aabb();
    const startX = Math.floor(box.minX + 0.0001);
    const endX = Math.floor(box.maxX - 0.0001);
    const startY = Math.floor(box.minY + 0.0001);
    const endY = Math.floor(box.maxY - 0.0001);
    const startZ = Math.floor(box.minZ + 0.0001);
    const endZ = Math.floor(box.maxZ - 0.0001);

    for (let y = startY; y <= endY; y += 1) {
      for (let z = startZ; z <= endZ; z += 1) {
        for (let x = startX; x <= endX; x += 1) {
          if (!this.isSolidAt(x + 0.5, y + 0.5, z + 0.5)) continue;
          if (axis === 'x') {
            if (delta > 0) this.position.x = x - PLAYER_HALF_WIDTH - 0.0001;
            else this.position.x = x + 1 + PLAYER_HALF_WIDTH + 0.0001;
            this.velocity.x = 0;
          } else {
            if (delta > 0) this.position.z = z - PLAYER_HALF_WIDTH - 0.0001;
            else this.position.z = z + 1 + PLAYER_HALF_WIDTH + 0.0001;
            this.velocity.z = 0;
          }
          return;
        }
      }
    }
  }

  private moveVertical(delta: number): void {
    if (delta === 0) return;
    this.position.y += delta;
    const box = this.aabb();
    const startX = Math.floor(box.minX + 0.0001);
    const endX = Math.floor(box.maxX - 0.0001);
    const startZ = Math.floor(box.minZ + 0.0001);
    const endZ = Math.floor(box.maxZ - 0.0001);
    const startY = Math.floor(box.minY + 0.0001);
    const endY = Math.floor(box.maxY - 0.0001);

    for (let y = startY; y <= endY; y += 1) {
      for (let z = startZ; z <= endZ; z += 1) {
        for (let x = startX; x <= endX; x += 1) {
          if (!this.isSolidAt(x + 0.5, y + 0.5, z + 0.5)) continue;
          if (delta > 0) {
            this.position.y = y - PLAYER_HEIGHT - 0.0001;
          } else {
            this.position.y = y + 1 + 0.0001;
            this.onGround = true;
          }
          this.velocity.y = 0;
          return;
        }
      }
    }
  }
}

function approach(current: number, target: number, amount: number): number {
  if (current < target) return Math.min(current + amount, target);
  if (current > target) return Math.max(current - amount, target);
  return target;
}

export { PLAYER_HALF_WIDTH, PLAYER_HEIGHT };
