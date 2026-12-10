/**
 * Low-poly mob models, built from boxes and palette colours in code.
 * The renderer owns the scene; this module only builds and animates a group.
 */

import * as THREE from 'three';
import type { MobKind } from '../contracts';
import { PALETTE, type PaletteKey } from '../art/palette';

interface MobParts {
  wings?: THREE.Object3D[];
  legs?: THREE.Object3D[];
  arms?: THREE.Object3D[];
  glow?: THREE.Object3D;
  eyes?: THREE.Object3D[];
}

function material(key: PaletteKey, options: { glow?: boolean } = {}): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: new THREE.Color(PALETTE[key]),
    transparent: Boolean(options.glow),
    opacity: options.glow ? 0.62 : 1,
    blending: options.glow ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthWrite: !options.glow,
  });
}

function box(
  width: number,
  height: number,
  depth: number,
  key: PaletteKey,
  x = 0,
  y = 0,
  z = 0,
  glow = false,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material(key, { glow }));
  mesh.position.set(x, y, z);
  return mesh;
}

/**
 * A gull: pale body with dark wings and a dark tail, so it reads as a bird
 * against a bright sky instead of as a white cloud.
 */
function buildBird(): THREE.Group {
  const group = new THREE.Group();
  const body = box(0.34, 0.24, 0.62, 'paper', 0, 0, 0);
  group.add(body);
  const belly = box(0.26, 0.12, 0.5, 'chalk', 0, -0.12, 0.02);
  group.add(belly);
  const head = box(0.22, 0.2, 0.22, 'paper', 0, 0.14, -0.32);
  group.add(head);
  const beak = box(0.09, 0.07, 0.16, 'ember', 0, 0.12, -0.46);
  group.add(beak);
  const tail = box(0.2, 0.06, 0.3, 'ash', 0, 0.02, 0.42);
  group.add(tail);

  const wings: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.16, 0.06, 0);
    const wing = box(0.62, 0.05, 0.28, 'slate', side * 0.32, 0, 0);
    const tip = box(0.16, 0.05, 0.22, 'ink', side * 0.66, 0, 0.06);
    pivot.add(wing, tip);
    group.add(pivot);
    wings.push(pivot);
  }
  group.userData.parts = { wings } satisfies MobParts;
  group.scale.setScalar(0.9);
  return group;
}

function buildHerd(): THREE.Group {
  const group = new THREE.Group();
  const body = box(0.78, 0.62, 1.1, 'cherryBark', 0, 0.78, 0);
  group.add(body);
  const chest = box(0.66, 0.42, 0.5, 'sand', 0, 0.68, -0.55);
  group.add(chest);
  const head = box(0.46, 0.44, 0.46, 'sandLight', 0, 1.0, -0.82);
  group.add(head);
  const snout = box(0.3, 0.2, 0.22, 'bark', 0, 0.9, -1.08);
  group.add(snout);
  const hornLeft = box(0.08, 0.26, 0.08, 'paper', -0.16, 1.26, -0.84);
  const hornRight = box(0.08, 0.26, 0.08, 'paper', 0.16, 1.26, -0.84);
  group.add(hornLeft, hornRight);

  const legs: THREE.Object3D[] = [];
  for (const x of [-0.26, 0.26]) {
    for (const z of [-0.34, 0.34]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.52, z);
      const leg = box(0.16, 0.52, 0.16, 'barkDeep', 0, -0.26, 0);
      pivot.add(leg);
      group.add(pivot);
      legs.push(pivot);
    }
  }
  group.userData.parts = { legs } satisfies MobParts;
  return group;
}

function buildFirefly(): THREE.Group {
  const group = new THREE.Group();
  const body = box(0.12, 0.12, 0.2, 'emberDeep', 0, 0, 0);
  group.add(body);
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 6, 4),
    material('sunGold', { glow: true }),
  );
  group.add(glow);
  const wingLeft = box(0.2, 0.02, 0.12, 'paper', -0.12, 0.08, 0);
  const wingRight = box(0.2, 0.02, 0.12, 'paper', 0.12, 0.08, 0);
  group.add(wingLeft, wingRight);
  group.userData.parts = { glow, wings: [wingLeft, wingRight] } satisfies MobParts;
  return group;
}

function buildShade(): THREE.Group {
  const group = new THREE.Group();
  const body = box(0.62, 1.25, 0.42, 'void', 0, 0.78, 0);
  group.add(body);
  const cloak = box(0.82, 0.5, 0.5, 'ink', 0, 0.35, 0.02);
  group.add(cloak);
  const head = box(0.5, 0.46, 0.46, 'shadow', 0, 1.55, -0.02);
  group.add(head);
  group.add(head);
  const eyeLeft = box(0.1, 0.08, 0.04, 'ember', -0.12, 1.58, -0.26, true);
  const eyeRight = box(0.1, 0.08, 0.04, 'ember', 0.12, 1.58, -0.26, true);
  group.add(eyeLeft, eyeRight);

  const arms: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.4, 1.2, 0);
    const arm = box(0.16, 0.9, 0.16, 'shadow', 0, -0.4, 0);
    pivot.add(arm);
    group.add(pivot);
    arms.push(pivot);
  }
  group.userData.parts = { arms, eyes: [eyeLeft, eyeRight] } satisfies MobParts;
  group.scale.setScalar(1.05);
  return group;
}

export function createMobModel(kind: MobKind): THREE.Group {
  switch (kind) {
    case 'bird':
      return buildBird();
    case 'herd':
      return buildHerd();
    case 'firefly':
      return buildFirefly();
    case 'shade':
      return buildShade();
  }
}

/** Cheap local animation. The manager owns world position and yaw. */
export function animateMobModel(
  group: THREE.Group,
  kind: MobKind,
  time: number,
  moving: boolean,
): void {
  const parts = group.userData.parts as MobParts | undefined;
  if (!parts) return;
  const speed = moving ? 1 : 0.35;
  if (kind === 'bird' && parts.wings) {
    const flap = Math.sin(time * 9) * 0.55 * speed;
    for (let index = 0; index < parts.wings.length; index += 1) {
      parts.wings[index]!.rotation.z = index === 0 ? flap : -flap;
    }
  } else if (kind === 'herd' && parts.legs) {
    for (let index = 0; index < parts.legs.length; index += 1) {
      parts.legs[index]!.rotation.x = Math.sin(time * 7 + index * Math.PI * 0.5) * 0.45 * speed;
    }
  } else if (kind === 'firefly') {
    if (parts.glow) {
      const pulse = 0.82 + Math.sin(time * 5.5) * 0.18;
      parts.glow.scale.setScalar(pulse);
    }
    if (parts.wings) {
      for (let index = 0; index < parts.wings.length; index += 1) {
        parts.wings[index]!.rotation.z = Math.sin(time * 28 + index) * 0.5;
      }
    }
  } else if (kind === 'shade' && parts.arms) {
    for (let index = 0; index < parts.arms.length; index += 1) {
      parts.arms[index]!.rotation.x = Math.sin(time * 2.2 + index * Math.PI) * 0.18;
    }
  }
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
