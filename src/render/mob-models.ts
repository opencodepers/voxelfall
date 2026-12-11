/**
 * Mob model dispatch. Basic mobs live in `mob-models-basic.ts`; the farm
 * animals live in `animal-models.ts`. The renderer only calls these three.
 */

import * as THREE from 'three';
import type { MobKind } from '../contracts';
import { animateAnimalModel, createAnimalModel, type AnimalModelKind } from './animal-models';
import { animateBasicModel, buildBasicModel, type BasicMobKind } from './mob-models-basic';

function isAnimal(kind: MobKind | AnimalModelKind): kind is AnimalModelKind {
  return kind === 'cow' || kind === 'sheep' || kind === 'chicken';
}

export function createMobModel(kind: MobKind | AnimalModelKind): THREE.Group {
  if (isAnimal(kind)) return createAnimalModel(kind);
  return buildBasicModel(kind as BasicMobKind);
}

/** Cheap local animation. The manager owns world position and yaw. */
export function animateMobModel(
  group: THREE.Group,
  kind: MobKind | AnimalModelKind,
  time: number,
  moving: boolean,
): void {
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
