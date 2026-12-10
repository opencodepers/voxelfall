/**
 * Phase 4 life: lightweight, palette-driven mobs.
 *
 * The manager owns behaviour only. It never touches Three or the DOM; the
 * renderer consumes `getRenderStates()` and draws the low-poly models from
 * `render/mob-models.ts`. Movement is simple steering, not pathfinding.
 */

import type { MobKind, MobRenderState, Vec3 } from '../contracts';
import { BlockIds, SEA_LEVEL } from '../world/blocks';

export interface MobWorld {
  getBlock(x: number, y: number, z: number): number;
  surfaceY(x: number, z: number): number;
  isChunkLoaded?(x: number, z: number): boolean;
}

export interface MobManagerOptions {
  seed?: number;
  maxPassive?: number;
  maxHostile?: number;
}

export interface MobHit {
  readonly id: number;
  readonly kind: MobKind;
  readonly position: Vec3;
  readonly damage: number;
  readonly health: number;
  readonly killed: boolean;
}

interface Mob {
  id: number;
  kind: MobKind;
  position: Vec3;
  velocity: Vec3;
  yaw: number;
  health: number;
  maxHealth: number;
  flash: number;
  attackCooldown: number;
  wanderTimer: number;
  anchor: Vec3;
  phase: number;
  alive: boolean;
}

const PASSIVE_KINDS: readonly MobKind[] = ['bird', 'herd', 'firefly'];
const MAX_RENDER_DISTANCE = 72;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function distanceSq(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

function isLiquid(id: number): boolean {
  return id === BlockIds.brine || id === BlockIds.lava;
}

function isSolid(id: number): boolean {
  return id !== BlockIds.air && !isLiquid(id);
}

function raySphere(origin: Vec3, direction: Vec3, center: Vec3, radius: number): number | null {
  const ox = origin.x - center.x;
  const oy = origin.y - center.y;
  const oz = origin.z - center.z;
  const b = ox * direction.x + oy * direction.y + oz * direction.z;
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  const discriminant = b * b - c;
  if (discriminant < 0) return null;
  const root = Math.sqrt(discriminant);
  const t = -b - root;
  if (t >= 0) return t;
  const t2 = -b + root;
  return t2 >= 0 ? t2 : null;
}

function mobRadius(kind: MobKind): number {
  switch (kind) {
    case 'bird':
      return 0.55;
    case 'herd':
      return 0.9;
    case 'firefly':
      return 0.35;
    case 'shade':
      return 0.75;
  }
}

function mobHealth(kind: MobKind): number {
  switch (kind) {
    case 'bird':
      return 2;
    case 'herd':
      return 5;
    case 'firefly':
      return 1;
    case 'shade':
      return 7;
  }
}

export class MobManager {
  private readonly mobs: Mob[] = [];
  private readonly maxPassive: number;
  private readonly maxHostile: number;
  private readonly rngState: { value: number };
  private nextId = 1;
  private spawnTimer = 0;
  private playerDamage = 0;
  private initialized = false;

  constructor(options: MobManagerOptions = {}) {
    this.maxPassive = Math.max(4, options.maxPassive ?? 12);
    this.maxHostile = Math.max(1, options.maxHostile ?? 3);
    this.rngState = { value: (options.seed ?? 0x9e3779b9) >>> 0 };
  }

  get count(): number {
    return this.mobs.length;
  }

  get hostileCount(): number {
    let count = 0;
    for (const mob of this.mobs) if (mob.kind === 'shade') count += 1;
    return count;
  }

  /** Adds one mob at a safe ground position. Returns false when no ground is ready. */
  spawn(kind: MobKind, player: Vec3, world: MobWorld, timeOfDay = 0.5): boolean {
    if (kind === 'shade' && this.hostileCount >= this.maxHostile) return false;
    if (kind !== 'shade' && this.mobs.length >= this.maxPassive + this.maxHostile) return false;

    const angle = this.random() * Math.PI * 2;
    const distance = kind === 'firefly' ? 4 + this.random() * 8 : 12 + this.random() * 20;
    const x = player.x + Math.cos(angle) * distance;
    const z = player.z + Math.sin(angle) * distance;
    if (world.isChunkLoaded && !world.isChunkLoaded(x, z)) return false;

    const surface = world.surfaceY(Math.floor(x), Math.floor(z));
    const surfaceBlock = world.getBlock(Math.floor(x), surface, Math.floor(z));
    if (kind === 'bird') {
      // Well above roofs and treetops: a low bird reads as a floating blob.
      const y = Math.max(SEA_LEVEL + 12, surface + 14 + this.random() * 6);
      this.addMob(kind, { x, y, z }, timeOfDay);
      return true;
    }
    if (kind === 'firefly') {
      if (timeOfDay < 0.62 && timeOfDay > 0.2) return false;
      const y = surface + 1.2 + this.random() * 2.2;
      this.addMob(kind, { x, y, z }, timeOfDay);
      return true;
    }
    if (!isSolid(surfaceBlock)) return false;
    const y = surface + 1.01;
    this.addMob(kind, { x, y, z }, timeOfDay);
    return true;
  }

  update(dt: number, player: Vec3, timeOfDay: number, biome: string, world: MobWorld): void {
    const step = clamp(dt, 0.0001, 0.08);

    if (!this.initialized) {
      this.initialized = true;
      this.seedInitial(player, timeOfDay, biome, world);
    }

    this.spawnTimer -= step;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = 1.4 + this.random() * 1.8;
      this.trySpawn(player, timeOfDay, biome, world);
    }

    for (let index = this.mobs.length - 1; index >= 0; index -= 1) {
      const mob = this.mobs[index];
      if (!mob) continue;
      mob.flash = Math.max(0, mob.flash - step * 4);
      mob.attackCooldown = Math.max(0, mob.attackCooldown - step);
      mob.phase += step;

      const daylight = timeOfDay > 0.2 && timeOfDay < 0.82;
      if ((mob.kind === 'firefly' || mob.kind === 'shade') && daylight) {
        this.mobs.splice(index, 1);
        continue;
      }
      if (distanceSq(mob.position, player) > MAX_RENDER_DISTANCE * MAX_RENDER_DISTANCE) {
        this.mobs.splice(index, 1);
        continue;
      }

      switch (mob.kind) {
        case 'bird':
          this.updateBird(mob, step, world);
          break;
        case 'herd':
          this.updateHerd(mob, step, player, world);
          break;
        case 'firefly':
          this.updateFirefly(mob, step, player, world);
          break;
        case 'shade':
          this.updateShade(mob, step, player, world);
          break;
      }
    }
  }

  /** Raycast against mob bodies. The nearest hit wins. */
  hit(origin: Vec3, direction: Vec3, reach: number): MobHit | null {
    let bestIndex = -1;
    let bestT = reach;
    for (let index = 0; index < this.mobs.length; index += 1) {
      const mob = this.mobs[index];
      if (!mob?.alive) continue;
      const t = raySphere(origin, direction, mob.position, mobRadius(mob.kind));
      if (t !== null && t < bestT) {
        bestT = t;
        bestIndex = index;
      }
    }
    if (bestIndex < 0) return null;
    const mob = this.mobs[bestIndex];
    if (!mob) return null;
    const damage = mob.kind === 'shade' ? 2 : 1;
    mob.health -= damage;
    mob.flash = 1;
    const killed = mob.health <= 0;
    const hit: MobHit = {
      id: mob.id,
      kind: mob.kind,
      position: { ...mob.position },
      damage,
      health: Math.max(0, mob.health),
      killed,
    };
    if (killed) {
      mob.alive = false;
      this.mobs.splice(bestIndex, 1);
    }
    return hit;
  }

  /** Damage dealt to the player since the last call. */
  consumePlayerDamage(): number {
    const damage = this.playerDamage;
    this.playerDamage = 0;
    return damage;
  }

  getRenderStates(): MobRenderState[] {
    const states: MobRenderState[] = [];
    for (const mob of this.mobs) {
      if (!mob.alive) continue;
      states.push({
        id: mob.id,
        kind: mob.kind,
        position: { ...mob.position },
        yaw: mob.yaw,
        health: mob.health,
        maxHealth: mob.maxHealth,
        flash: mob.flash,
      });
    }
    return states;
  }

  clear(): void {
    this.mobs.length = 0;
    this.playerDamage = 0;
    this.initialized = false;
  }

  private seedInitial(player: Vec3, timeOfDay: number, biome: string, world: MobWorld): void {
    const herdCount = biome === 'meadow' || biome === 'cherry' || biome === 'forest' ? 3 : 1;
    for (let index = 0; index < herdCount; index += 1) this.spawn('herd', player, world, timeOfDay);
    for (let index = 0; index < 2; index += 1) this.spawn('bird', player, world, timeOfDay);
    if (timeOfDay < 0.2 || timeOfDay > 0.68) {
      for (let index = 0; index < 6; index += 1) this.spawn('firefly', player, world, timeOfDay);
    }
    if (timeOfDay < 0.2 || timeOfDay > 0.84) this.spawn('shade', player, world, timeOfDay);
  }

  private trySpawn(player: Vec3, timeOfDay: number, biome: string, world: MobWorld): void {
    const night = timeOfDay < 0.2 || timeOfDay > 0.82;
    const dusk = timeOfDay > 0.68 || timeOfDay < 0.18;
    if (night && this.hostileCount < this.maxHostile) {
      this.spawn('shade', player, world, timeOfDay);
      return;
    }
    if (dusk && this.countKind('firefly') < 10) {
      this.spawn('firefly', player, world, timeOfDay);
      return;
    }
    if (this.countKind('herd') < 4 && (biome === 'meadow' || biome === 'cherry' || biome === 'forest')) {
      this.spawn('herd', player, world, timeOfDay);
      return;
    }
    if (this.countKind('bird') < 3) this.spawn('bird', player, world, timeOfDay);
  }

  private countKind(kind: MobKind): number {
    let count = 0;
    for (const mob of this.mobs) if (mob.kind === kind) count += 1;
    return count;
  }

  private addMob(kind: MobKind, position: Vec3, timeOfDay: number): void {
    const health = mobHealth(kind);
    this.mobs.push({
      id: this.nextId++,
      kind,
      position: { ...position },
      velocity: { x: 0, y: 0, z: 0 },
      yaw: this.random() * Math.PI * 2,
      health,
      maxHealth: health,
      flash: 0,
      attackCooldown: 0,
      wanderTimer: 0,
      anchor: { ...position },
      phase: this.random() * Math.PI * 2,
      alive: true,
    });
    // Fireflies are only meaningful at dusk/night; keep the initial seed honest.
    if (kind === 'firefly' && timeOfDay > 0.2 && timeOfDay < 0.62) {
      this.mobs.pop();
    }
  }

  private updateBird(mob: Mob, dt: number, world: MobWorld): void {
    mob.wanderTimer -= dt;
    if (mob.wanderTimer <= 0) {
      mob.wanderTimer = 4 + this.random() * 5;
      const angle = this.random() * Math.PI * 2;
      const radius = 8 + this.random() * 18;
      mob.anchor.x = mob.position.x + Math.cos(angle) * radius;
      mob.anchor.z = mob.position.z + Math.sin(angle) * radius;
    }
    const dx = mob.anchor.x - mob.position.x;
    const dz = mob.anchor.z - mob.position.z;
    const length = Math.hypot(dx, dz) || 1;
    const speed = 2.4;
    mob.velocity.x += ((dx / length) * speed - mob.velocity.x) * Math.min(1, dt * 1.4);
    mob.velocity.z += ((dz / length) * speed - mob.velocity.z) * Math.min(1, dt * 1.4);
    mob.position.x += mob.velocity.x * dt;
    mob.position.z += mob.velocity.z * dt;
    const surface = world.surfaceY(Math.floor(mob.position.x), Math.floor(mob.position.z));
    // High above roofs and treetops. At roof height a gull reads as a cloud.
    const targetY = Math.max(SEA_LEVEL + 14, surface + 16) + Math.sin(mob.phase * 1.7) * 0.8;
    mob.position.y += (targetY - mob.position.y) * Math.min(1, dt * 1.2);
    mob.yaw = Math.atan2(-mob.velocity.x, -mob.velocity.z);
  }

  private updateHerd(mob: Mob, dt: number, player: Vec3, world: MobWorld): void {
    const dx = mob.position.x - player.x;
    const dz = mob.position.z - player.z;
    const distance = Math.hypot(dx, dz);
    mob.wanderTimer -= dt;
    let speed = 1.1;
    let dirX = 0;
    let dirZ = 0;
    if (distance < 7.5) {
      dirX = dx / (distance || 1);
      dirZ = dz / (distance || 1);
      speed = 3.4;
      mob.wanderTimer = Math.max(mob.wanderTimer, 0.8);
    } else {
      if (mob.wanderTimer <= 0) {
        mob.wanderTimer = 2 + this.random() * 4;
        const angle = this.random() * Math.PI * 2;
        mob.anchor.x = Math.cos(angle);
        mob.anchor.z = Math.sin(angle);
      }
      dirX = mob.anchor.x;
      dirZ = mob.anchor.z;
    }
    const nextX = mob.position.x + dirX * speed * dt;
    const nextZ = mob.position.z + dirZ * speed * dt;
    const surface = world.surfaceY(Math.floor(nextX), Math.floor(nextZ));
    const block = world.getBlock(Math.floor(nextX), surface, Math.floor(nextZ));
    if (isSolid(block)) {
      mob.position.x = nextX;
      mob.position.z = nextZ;
      mob.position.y = surface + 1.01;
      mob.yaw = Math.atan2(-dirX, -dirZ);
    } else {
      mob.wanderTimer = 0;
      mob.anchor.x = -dirX;
      mob.anchor.z = -dirZ;
    }
  }

  private updateFirefly(mob: Mob, dt: number, player: Vec3, world: MobWorld): void {
    mob.anchor.x += (player.x - mob.anchor.x) * Math.min(1, dt * 0.18);
    mob.anchor.z += (player.z - mob.anchor.z) * Math.min(1, dt * 0.18);
    const orbit = mob.phase * 0.9 + mob.id;
    const radius = 2.5 + (mob.id % 5) * 0.7;
    mob.position.x = mob.anchor.x + Math.cos(orbit) * radius;
    mob.position.z = mob.anchor.z + Math.sin(orbit * 0.8) * radius;
    const surface = world.surfaceY(Math.floor(mob.position.x), Math.floor(mob.position.z));
    mob.position.y = surface + 1.4 + Math.sin(mob.phase * 2.2 + mob.id) * 0.7;
    mob.yaw = orbit;
  }

  private updateShade(mob: Mob, dt: number, player: Vec3, world: MobWorld): void {
    const dx = player.x - mob.position.x;
    const dz = player.z - mob.position.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 26) {
      const speed = 2.35;
      const nextX = mob.position.x + (dx / (distance || 1)) * speed * dt;
      const nextZ = mob.position.z + (dz / (distance || 1)) * speed * dt;
      const surface = world.surfaceY(Math.floor(nextX), Math.floor(nextZ));
      const block = world.getBlock(Math.floor(nextX), surface, Math.floor(nextZ));
      if (isSolid(block)) {
        mob.position.x = nextX;
        mob.position.z = nextZ;
        mob.position.y = surface + 1.01;
      }
      mob.yaw = Math.atan2(-dx, -dz);
      if (distance < 1.8 && mob.attackCooldown <= 0) {
        mob.attackCooldown = 1.25;
        this.playerDamage += 1;
      }
    } else {
      mob.wanderTimer -= dt;
      if (mob.wanderTimer <= 0) {
        mob.wanderTimer = 2 + this.random() * 3;
        const angle = this.random() * Math.PI * 2;
        mob.anchor.x = Math.cos(angle);
        mob.anchor.z = Math.sin(angle);
      }
      const nextX = mob.position.x + mob.anchor.x * 0.8 * dt;
      const nextZ = mob.position.z + mob.anchor.z * 0.8 * dt;
      const surface = world.surfaceY(Math.floor(nextX), Math.floor(nextZ));
      if (isSolid(world.getBlock(Math.floor(nextX), surface, Math.floor(nextZ)))) {
        mob.position.x = nextX;
        mob.position.z = nextZ;
        mob.position.y = surface + 1.01;
      }
    }
  }

  private random(): number {
    let value = (this.rngState.value += 0x6d2b79f5);
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }
}

export { PASSIVE_KINDS };
