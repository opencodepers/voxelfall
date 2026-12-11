/**
 * Village bird model: a small dark body with two wings that beat in flight and
 * fold when the bird lands.
 */

import * as THREE from 'three';
import { PALETTE, type PaletteKey } from '../art/palette';

interface BirdParts {
  body?: THREE.Object3D;
  wings?: THREE.Object3D[];
}

function material(key: PaletteKey): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(PALETTE[key]) });
}

function box(width: number, height: number, depth: number, key: PaletteKey, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material(key));
  mesh.position.set(x, y, z);
  return mesh;
}

export function createVillageBirdModel(): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.add(box(0.22, 0.18, 0.42, 'ink', 0, 0, 0));
  body.add(box(0.12, 0.12, 0.14, 'ink', 0, 0.04, -0.26));
  body.add(box(0.08, 0.05, 0.12, 'emberDeep', 0, 0.02, -0.36));
  body.add(box(0.16, 0.04, 0.2, 'slate', 0, 0.02, 0.28));
  const wings: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.11, 0.04, 0);
    pivot.add(box(0.34, 0.04, 0.24, 'slate', side * 0.17, 0, 0));
    body.add(pivot);
    wings.push(pivot);
  }
  group.add(body);
  group.userData.parts = { body, wings } satisfies BirdParts;
  return group;
}

export function animateVillageBirdModel(group: THREE.Group, time: number, moving: boolean): void {
  const parts = group.userData.parts as BirdParts | undefined;
  if (!parts) return;
  const beat = moving ? Math.sin(time * 9) * 0.55 : 0.05;
  for (const wing of parts.wings ?? []) wing.rotation.z = beat;
  if (parts.body) parts.body.position.y = moving ? Math.sin(time * 9) * 0.03 : 0;
}
