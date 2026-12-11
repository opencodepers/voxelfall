/**
 * Mob model dispatch. Basic mobs live in `mob-models-basic.ts`; the farm
 * animals live in `animal-models.ts`. The renderer only calls these three.
 */

import * as THREE from 'three';
import type { MobKind } from '../contracts';
import { animateAnimalModel, createAnimalModel, type AnimalModelKind } from './animal-models';
import { createHandModel } from './hand-model';
import { createParticleModel } from './particle-model';
import { animateBasicModel, buildBasicModel, type BasicMobKind } from './mob-models-basic';

type ExtraKind = AnimalModelKind | 'hand' | `particle:${string}`;

function isHand(kind: MobKind | ExtraKind): kind is 'hand' {
  return kind === 'hand';
}

function isParticle(kind: MobKind | ExtraKind): kind is `particle:${string}` {
  return typeof kind === 'string' && kind.startsWith('particle:');
}

function isAnimal(kind: MobKind | ExtraKind): kind is AnimalModelKind {
  return kind === 'cow' || kind === 'sheep' || kind === 'chicken';
}

export function createMobModel(kind: MobKind | ExtraKind): THREE.Group {
  if (isHand(kind)) return createHandModel();
  if (isParticle(kind)) return createParticleModel(kind.slice('particle:'.length));
  if (isAnimal(kind)) return createAnimalModel(kind);
  return buildBasicModel(kind as BasicMobKind);
}

/** Cheap local animation. The manager owns world position and yaw. */
export function animateMobModel(
  group: THREE.Group,
  kind: MobKind | ExtraKind,
  time: number,
  moving: boolean,
): void {
  if (isHand(kind) || isParticle(kind)) return;
  if (isAnimal(kind)) {
    animateAnimalModel(group, kind, time, moving);
    return;
  }
  animateBasicModel(group, kind as BasicMobKind, time, moving);
}

export function disposeMobModel(group: THREE.Group): void {
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const materialValue = object.material;
    if (Array.isArray(materialValue)) {
      for (const entry of materialValue) entry.dispose();
    } else {
      materialValue.dispose();
    }
  });
}
