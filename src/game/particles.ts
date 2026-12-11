/**
 * One shared particle pool for dust, splashes, block bursts, smoke, rain,
 * puddles, warm motes and campfire flame.
 *
 * Particles are drawn as small mob cubes, so the renderer needs no new hook.
 * The pool is fixed: MAX_PARTICLES slots are reused and a full pool drops new
 * spawns. Rain has its own budget, so a downpour never starves the smoke.
 */

import {
  Events,
  type EventBus,
  type ItemId,
  type MobKind,
  type MobRenderState,
  type Vec3,
} from '../contracts';
import { itemForBlock } from './items';
import { SMOKE_RISE, SMOKE_WIND } from './chimney-smoke';

/** Hard cap on live particles. Rain may use RAIN_LIMIT of them. */
export const MAX_PARTICLES = 520;
/** Rain budget, so a downpour never starves the smoke and the glow. */
export const RAIN_LIMIT = 400;

/** Where a puff starts: a block corner, world space. */
export interface ParticleSpot {
  x: number;
  y: number;
  z: number;
}

interface Particle {
  itemId: ItemId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  spin: number;
  /** Downward pull per second. Dust falls fast, chimney smoke barely at all. */
  gravity: number;
}

function emptyParticle(): Particle {
  return { itemId: '', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, spin: 0, gravity: 14 };
}

/** Map an item to one small palette cube. */
function particleKind(itemId: ItemId): string {
  const name = itemId.startsWith('block:') ? itemId.slice(6) : itemId;
  if (name === 'meadow' || name === 'canopy' || name === 'cherryleaves' || name === 'cactus') return 'particle:grass';
  if (name === 'dune' || name === 'sandstone') return 'particle:sand';
  if (name === 'timber' || name === 'planks' || name === 'cherrylog') return 'particle:bark';
  if (name === 'snow' || name === 'snowgrass') return 'particle:snow';
  if (name === 'glowshard' || name === 'glass') return 'particle:crystal';
  if (name === 'stone' || name === 'basalt' || name === 'gravel' || name === 'deeprock' || name === 'mossrock' || name === 'coal' || name === 'ferrite' || name === 'emberore') return 'particle:stone';
  if (name === 'loam') return 'particle:soil';
  if (name === 'smoke') return 'particle:fog';
  if (name === 'glow') return 'particle:sunGold';
  if (name === 'rain') return 'particle:rain';
  if (name === 'puddle') return 'particle:puddle';
  if (name === 'flame') return 'particle:ember';
  return 'particle:paper';
}

export class ParticlePool {
  private readonly items: Particle[] = Array.from({ length: MAX_PARTICLES }, emptyParticle);
  private count = 0;
  private rainCount = 0;
  private swingPending = false;

  constructor(events?: EventBus) {
    events?.on(Events.BlockBroken, ({ blockId, position }) => {
      this.burstBlock(blockId, position, 8);
      this.swingPending = true;
    });
    events?.on(Events.BlockPlaced, ({ blockId, position }) => {
      this.burstBlock(blockId, position, 6);
      this.swingPending = true;
    });
  }

  get cap(): number {
    return MAX_PARTICLES;
  }

  get activeCount(): number {
    return this.count;
  }

  /** True once after a break or place, so the hand can swing. */
  takeSwing(): boolean {
    const value = this.swingPending;
    this.swingPending = false;
    return value;
  }

  burstBlock(blockId: number, position: Vec3, count: number): void {
    const itemId = itemForBlock(blockId);
    if (itemId) {
      this.burst(itemId, { x: position.x + 0.5, y: position.y + 0.5, z: position.z + 0.5 }, count);
    }
  }

  burst(itemId: ItemId, position: Vec3, count: number, speed = 2.4): void {
    for (let index = 0; index < count; index += 1) {
      if (this.count >= MAX_PARTICLES) return;
      const particle = this.items[this.count];
      if (!particle) return;
      this.count += 1;
      const angle = Math.random() * Math.PI * 2;
      const spread = Math.random() * speed;
      particle.itemId = itemId;
      particle.x = position.x + (Math.random() - 0.5) * 0.5;
      particle.y = position.y + Math.random() * 0.4;
      particle.z = position.z + (Math.random() - 0.5) * 0.5;
      particle.vx = Math.cos(angle) * spread;
      particle.vz = Math.sin(angle) * spread;
      particle.vy = 1.2 + Math.random() * speed;
      particle.maxLife = 0.45 + Math.random() * 0.35;
      particle.life = particle.maxLife;
      particle.spin = Math.random() * Math.PI * 2;
      particle.gravity = 14;
    }
  }

  /**
   * One chimney puff: a slow rise, almost no fall, a long soft life and a
   * sideways lean that follows the wind, so a column never looks like a pipe.
   */
  smoke(spot: ParticleSpot, wind = 0.5): void {
    if (this.count >= MAX_PARTICLES) return;
    const particle = this.items[this.count];
    if (!particle) return;
    this.count += 1;
    particle.itemId = 'smoke';
    particle.x = spot.x + 0.5 + (Math.random() - 0.5) * 0.35;
    particle.y = spot.y + Math.random() * 0.3;
    particle.z = spot.z + 0.5 + (Math.random() - 0.5) * 0.35;
    particle.vx = SMOKE_WIND * (0.4 + wind * 1.6) + (Math.random() - 0.5) * 0.04;
    particle.vz = (Math.random() - 0.5) * 0.05;
    particle.vy = SMOKE_RISE + Math.random() * 0.08;
    particle.gravity = 0.02;
    particle.maxLife = 4.4;
    particle.life = particle.maxLife;
    particle.spin = Math.random() * Math.PI * 2;
  }

  /**
   * One warm mote of light near a torch, lantern or hanging light. It is drawn
   * unlit, so a room still reads warm at night without a light engine.
   */
  glow(spot: ParticleSpot): void {
    if (this.count >= MAX_PARTICLES) return;
    const particle = this.items[this.count];
    if (!particle) return;
    this.count += 1;
    particle.itemId = 'glow';
    particle.x = spot.x + 0.5 + (Math.random() - 0.5) * 0.5;
    particle.y = spot.y + 0.35 + Math.random() * 0.3;
    particle.z = spot.z + 0.5 + (Math.random() - 0.5) * 0.5;
    particle.vx = (Math.random() - 0.5) * 0.06;
    particle.vz = (Math.random() - 0.5) * 0.06;
    particle.vy = 0.03 + Math.random() * 0.05;
    particle.gravity = 0;
    particle.maxLife = 1.4;
    particle.life = particle.maxLife;
    particle.spin = Math.random() * Math.PI * 2;
  }

  /**
   * One rain streak: a fast fall, a lean from the wind and a short life, so it
   * reads as a line and not a dot.
   */
  rain(spot: ParticleSpot, wind: number): void {
    if (this.count >= MAX_PARTICLES || this.rainCount >= RAIN_LIMIT) return;
    const particle = this.items[this.count];
    if (!particle) return;
    this.count += 1;
    this.rainCount += 1;
    particle.itemId = 'rain';
    particle.x = spot.x + Math.random();
    particle.y = spot.y + Math.random() * 0.6;
    particle.z = spot.z + Math.random();
    particle.vx = (0.2 + wind) * 1.6;
    particle.vz = wind * 0.4;
    particle.vy = -16;
    particle.gravity = 0;
    particle.maxLife = 0.42;
    particle.life = particle.maxLife;
    particle.spin = 0;
  }

  /** One flat puddle plate on the ground; it fades after a few seconds. */
  puddle(spot: ParticleSpot): void {
    if (this.count >= MAX_PARTICLES) return;
    const particle = this.items[this.count];
    if (!particle) return;
    this.count += 1;
    particle.itemId = 'puddle';
    particle.x = spot.x + 0.5;
    particle.y = spot.y + 0.02;
    particle.z = spot.z + 0.5;
    particle.vx = 0;
    particle.vz = 0;
    particle.vy = 0;
    particle.gravity = 0;
    particle.maxLife = 7;
    particle.life = particle.maxLife;
    particle.spin = 0;
  }

  /** One flame puff from the campfire: a short warm rise, no fall. */
  flame(spot: ParticleSpot): void {
    if (this.count >= MAX_PARTICLES) return;
    const particle = this.items[this.count];
    if (!particle) return;
    this.count += 1;
    particle.itemId = 'flame';
    particle.x = spot.x + 0.5 + (Math.random() - 0.5) * 0.4;
    particle.y = spot.y + Math.random() * 0.3;
    particle.z = spot.z + 0.5 + (Math.random() - 0.5) * 0.4;
    particle.vx = (Math.random() - 0.5) * 0.2;
    particle.vz = (Math.random() - 0.5) * 0.2;
    particle.vy = 0.9 + Math.random() * 0.5;
    particle.gravity = -0.4;
    particle.maxLife = 0.55;
    particle.life = particle.maxLife;
    particle.spin = Math.random() * Math.PI * 2;
  }

  dust(itemId: ItemId, position: Vec3, count = 4): void {
    this.burst(itemId, position, count, 0.9);
  }

  splash(position: Vec3): void {
    this.burst('block:glowshard', position, 14, 4);
  }

  update(dt: number): void {
    const step = Math.min(0.05, Math.max(0.001, dt));
    for (let index = this.count - 1; index >= 0; index -= 1) {
      const particle = this.items[index];
      if (!particle) continue;
      particle.life -= step;
      if (particle.life <= 0) {
        if (particle.itemId === 'rain') this.rainCount = Math.max(0, this.rainCount - 1);
        this.count -= 1;
        const last = this.items[this.count];
        if (last && index !== this.count) this.items[index] = last;
        this.items[this.count] = particle;
        continue;
      }
      particle.vy -= particle.gravity * step;
      particle.x += particle.vx * step;
      particle.y += particle.vy * step;
      particle.z += particle.vz * step;
      particle.spin += step * 8;
    }
    this.publish();
  }

  getMobStates(): MobRenderState[] {
    const states: MobRenderState[] = [];
    for (let index = 0; index < this.count; index += 1) {
      const particle = this.items[index];
      if (!particle) continue;
      states.push({
        id: 50000 + index,
        kind: particleKind(particle.itemId) as unknown as MobKind,
        position: { x: particle.x, y: particle.y, z: particle.z },
        yaw: particle.spin,
        health: 1,
        maxHealth: 1,
        flash: 0,
      });
    }
    return states;
  }

  clear(): void {
    this.count = 0;
    this.rainCount = 0;
    this.swingPending = false;
  }

  private publish(): void {
    if (typeof window === 'undefined' || !window.location.search.includes('debug=1')) return;
    (window as unknown as { __vfParticles?: unknown }).__vfParticles = {
      cap: MAX_PARTICLES,
      count: () => this.count,
      burst: (itemId: ItemId, x: number, y: number, z: number, n: number) =>
        this.burst(itemId, { x, y, z }, n),
      clear: () => this.clear(),
    };
  }
}
