/**
 * Farm animal models: cow, sheep and chicken. Each is a few boxes in palette
 * colours, with a soft blob shadow, a walk bob and a head that turns at rest.
 */

import * as THREE from 'three';
import { PALETTE, type PaletteKey } from '../art/palette';

export type AnimalModelKind = 'cow' | 'sheep' | 'chicken';

interface AnimalParts {
  body?: THREE.Object3D;
  head?: THREE.Object3D;
  legs?: THREE.Object3D[];
  wings?: THREE.Object3D[];
}

function material(key: PaletteKey): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(PALETTE[key]) });
}

function box(
  width: number,
  height: number,
  depth: number,
  key: PaletteKey,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material(key));
  mesh.position.set(x, y, z);
  return mesh;
}

/** A flat dark patch under the animal: cheaper than a real shadow map. */
function blob(width: number, depth: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, 0.02, depth),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(PALETTE.void),
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }),
  );
  mesh.position.y = 0.02;
  return mesh;
}

function legsAt(xs: number[], zs: number[], height: number, key: PaletteKey): THREE.Object3D[] {
  const legs: THREE.Object3D[] = [];
  for (const x of xs) {
    for (const z of zs) {
      const pivot = new THREE.Group();
      pivot.position.set(x, height, z);
      pivot.add(box(0.16, height, 0.16, key, 0, -height / 2, 0));
      legs.push(pivot);
    }
  }
  return legs;
}

function buildCow(): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.add(box(0.92, 0.7, 1.3, 'paper', 0, 0.95, 0));
  body.add(box(0.94, 0.34, 0.42, 'bark', 0, 1.02, 0.22));
  body.add(box(0.94, 0.28, 0.34, 'bark', 0, 0.86, -0.32));
  const head = new THREE.Group();
  head.position.set(0, 1.12, -0.8);
  head.add(box(0.5, 0.46, 0.5, 'paper', 0, 0, 0));
  head.add(box(0.34, 0.24, 0.2, 'blossom', 0, -0.1, -0.32));
  head.add(box(0.08, 0.2, 0.08, 'chalk', -0.18, 0.28, 0));
  head.add(box(0.08, 0.2, 0.08, 'chalk', 0.18, 0.28, 0));
  head.add(box(0.16, 0.08, 0.1, 'barkDeep', -0.3, 0.06, 0));
  head.add(box(0.16, 0.08, 0.1, 'barkDeep', 0.3, 0.06, 0));
  body.add(head);
  group.add(body);
  const legs = legsAt([-0.3, 0.3], [-0.46, 0.46], 0.55, 'barkDeep');
  for (const leg of legs) group.add(leg);
  group.add(blob(1.0, 1.4));
  group.userData.parts = { body, head, legs } satisfies AnimalParts;
  return group;
}

function buildSheep(): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.add(box(0.86, 0.76, 1.1, 'chalk', 0, 0.92, 0));
  body.add(box(0.5, 0.24, 0.5, 'paper', 0, 1.32, 0.1));
  body.add(box(0.34, 0.2, 0.34, 'paper', 0, 1.3, -0.34));
  const head = new THREE.Group();
  head.position.set(0, 1.02, -0.66);
  head.add(box(0.42, 0.42, 0.44, 'ash', 0, 0, 0));
  head.add(box(0.12, 0.1, 0.22, 'ash', -0.26, 0.1, 0));
  head.add(box(0.12, 0.1, 0.22, 'ash', 0.26, 0.1, 0));
  head.add(box(0.2, 0.12, 0.1, 'ink', 0, -0.08, -0.24));
  body.add(head);
  group.add(body);
  const legs = legsAt([-0.28, 0.28], [-0.38, 0.38], 0.5, 'slate');
  for (const leg of legs) group.add(leg);
  group.add(blob(0.95, 1.2));
  group.userData.parts = { body, head, legs } satisfies AnimalParts;
  return group;
}

function buildChicken(): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.add(box(0.42, 0.42, 0.52, 'paper', 0, 0.56, 0));
  body.add(box(0.2, 0.2, 0.16, 'ash', 0, 0.62, 0.3));
  const head = new THREE.Group();
  head.position.set(0, 0.84, -0.2);
  head.add(box(0.28, 0.28, 0.28, 'paper', 0, 0, 0));
  head.add(box(0.1, 0.14, 0.18, 'ember', 0, 0.18, 0));
  head.add(box(0.12, 0.08, 0.16, 'sunGold', 0, -0.02, -0.2));
  head.add(box(0.06, 0.1, 0.06, 'ember', 0, -0.16, -0.06));
  body.add(head);
  const wings: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.22, 0.62, 0);
    pivot.add(box(0.06, 0.26, 0.36, 'chalk', 0, 0, 0));
    body.add(pivot);
    wings.push(pivot);
  }
  group.add(body);
  const legs = legsAt([-0.1, 0.1], [0], 0.3, 'emberDeep');
  for (const leg of legs) group.add(leg);
  group.add(blob(0.5, 0.62));
  group.userData.parts = { body, head, legs, wings } satisfies AnimalParts;
  return group;
}

export function createAnimalModel(kind: AnimalModelKind): THREE.Group {
  if (kind === 'cow') return buildCow();
  if (kind === 'sheep') return buildSheep();
  return buildChicken();
}

export function animateAnimalModel(
  group: THREE.Group,
  kind: AnimalModelKind,
  time: number,
  moving: boolean,
): void {
  const parts = group.userData.parts as AnimalParts | undefined;
  if (!parts) return;
  const speed = moving ? 1 : 0.25;
  if (parts.legs) {
    for (let index = 0; index < parts.legs.length; index += 1) {
      parts.legs[index]!.rotation.x = Math.sin(time * 8 + index * Math.PI * 0.5) * 0.5 * speed;
    }
  }
  if (parts.body) {
    parts.body.position.y = moving ? Math.abs(Math.sin(time * 8)) * 0.05 : Math.sin(time * 1.4) * 0.012;
  }
  if (parts.head) {
    parts.head.rotation.y = moving ? 0 : Math.sin(time * 0.6 + group.id) * 0.55;
  }
  if (kind === 'chicken' && parts.wings) {
    const flutter = moving ? Math.sin(time * 18) * 0.25 : 0;
    for (const wing of parts.wings) wing.rotation.z = flutter;
  }
}
