/**
 * Farm animals and birds: the manager.
 *
 * It owns spawning and state only. Walk rules live in `animal-walk.ts`; the
 * renderer draws the models from `render/animal-models.ts` and the basic bird.
 */

import type { MobKind, MobRenderState, Vec3 } from '../contracts';
import type { AnimalSave } from './save';
import { SEA_LEVEL } from '../world/blocks';
import { findSpot, groundAt, updateBird, updateGround } from './animal-walk';
import {
  MAX_ANIMALS,
  MAX_BIRDS,
  MAX_CHICKENS,
  MAX_HERDS,
  type Animal,
  type AnimalKind,
  type AnimalWorld,
  type SpawnAnchor,
} from './animal-types';

export type { AnimalKind, AnimalWorld, SpawnAnchor } from './animal-types';
export { MAX_ANIMALS } from './animal-types';

export class AnimalManager {
  private readonly animals: Animal[] = [];
  private nextId = 10000;
  private initialized = false;
  private enabled = true;
  private updateMs = 0;
  private rng = 0x51ed270b;

  get count(): number {
    return this.animals.length;
  }

  get costMs(): number {
    return this.updateMs;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(value: boolean): void {
    this.enabled = value;
  }

  clear(): void {
    this.animals.length = 0;
    this.initialized = false;
    this.updateMs = 0;
  }

  update(dt: number, world: AnimalWorld, spawn: SpawnAnchor): void {
    if (!this.enabled) {
      this.updateMs = 0;
      return;
    }
    const start = performance.now();
    if (!this.initialized) {
      this.initialized = true;
      this.seed(spawn, world);
    }
    const step = Math.min(0.08, Math.max(0.0001, dt));
    for (const animal of this.animals) {
      if (animal.kind === 'bird') updateBird(animal, step, world);
      else updateGround(animal, step, world, () => this.random());
    }
    this.updateMs = performance.now() - start;
    this.publish();
  }

  /** Kind and position of each animal, for the world save. */
  toSave(): AnimalSave[] {
    return this.animals.map((animal) => ({
      kind: animal.kind,
      x: animal.position.x,
      y: animal.position.y,
      z: animal.position.z,
      yaw: animal.yaw,
    }));
  }

  /** Restore saved animals and stop the first-run seed from adding more. */
  restore(list: readonly AnimalSave[]): void {
    this.animals.length = 0;
    this.initialized = true;
    for (const entry of list.slice(0, MAX_ANIMALS)) {
      const kind = entry.kind as AnimalKind;
      if (kind !== 'cow' && kind !== 'sheep' && kind !== 'chicken' && kind !== 'bird') continue;
      const position = { x: entry.x, y: entry.y, z: entry.z };
      this.add(kind, position);
      const animal = this.animals[this.animals.length - 1];
      if (animal) {
        animal.yaw = entry.yaw;
        animal.anchor = { ...position };
        animal.target = { ...position };
      }
    }
  }

  getRenderStates(): MobRenderState[] {
    return this.animals.map((animal) => ({
      id: animal.id,
      // The renderer's MobKind union is closed; the model dispatch accepts
      // these extra kinds at run time.
      kind: animal.kind as unknown as MobKind,
      position: { ...animal.position },
      yaw: animal.yaw,
      health: 1,
      maxHealth: 1,
      flash: 0,
    }));
  }

  private seed(spawn: SpawnAnchor, world: AnimalWorld): void {
    for (let herd = 0; herd < MAX_HERDS; herd += 1) {
      const kind: AnimalKind = this.random() < 0.5 ? 'cow' : 'sheep';
      const centre = findSpot(spawn, 12, 42, world, true, () => this.random());
      if (!centre) continue;
      const size = 2 + Math.floor(this.random() * 4);
      for (let member = 0; member < size; member += 1) {
        const spot = findSpot(centre, 1, 4, world, true, () => this.random()) ?? centre;
        this.add(kind, spot);
      }
    }

    // The spawn looks at the village, so chickens go along that line.
    const forward = { x: -Math.sin(spawn.yaw), z: -Math.cos(spawn.yaw) };
    for (let index = 0; index < MAX_CHICKENS; index += 1) {
      const distance = 10 + this.random() * 8;
      const side = (this.random() - 0.5) * 8;
      const x = spawn.x + forward.x * distance - forward.z * side;
      const z = spawn.z + forward.z * distance + forward.x * side;
      const spot = groundAt(x, z, world, false);
      if (spot) this.add('chicken', spot);
    }

    for (let index = 0; index < MAX_BIRDS; index += 1) {
      const angle = this.random() * Math.PI * 2;
      const distance = 8 + this.random() * 22;
      const x = spawn.x + Math.cos(angle) * distance;
      const z = spawn.z + Math.sin(angle) * distance;
      const surface = world.surfaceY(Math.floor(x), Math.floor(z));
      const y = Math.max(SEA_LEVEL + 14, surface + 18);
      this.add('bird', { x, y, z });
      const bird = this.animals[this.animals.length - 1];
      if (bird) {
        bird.anchor = { x, y, z };
        bird.radius = 8 + this.random() * 10;
        bird.phase = this.random() * Math.PI * 2;
        bird.speed = 0.12 + this.random() * 0.08;
      }
    }
  }

  private add(kind: AnimalKind, position: Vec3): void {
    if (this.animals.length >= MAX_ANIMALS) return;
    this.animals.push({
      id: this.nextId++,
      kind,
      position: { ...position },
      target: { ...position },
      anchor: { ...position },
      yaw: this.random() * Math.PI * 2,
      pause: this.random() * 2,
      phase: this.random() * Math.PI * 2,
      radius: 0,
      speed: kind === 'cow' ? 0.9 : kind === 'sheep' ? 1.05 : 1.25,
      moving: false,
    });
  }

  /** Test-only probe, mounted only on the debug URL. */
  private publish(): void {
    if (typeof window === 'undefined' || !window.location.search.includes('debug=1')) return;
    (window as unknown as { __vfAnimals?: unknown }).__vfAnimals = {
      count: this.animals.length,
      updateMs: this.updateMs,
      enabled: this.enabled,
      setEnabled: (value: boolean) => this.setEnabled(value),
      list: () =>
        this.animals.map((animal) => ({
          kind: animal.kind,
          x: animal.position.x,
          y: animal.position.y,
          z: animal.position.z,
        })),
    };
  }

  private random(): number {
    let value = (this.rng += 0x6d2b79f5);
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }
}
