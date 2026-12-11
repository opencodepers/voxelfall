/**
 * Villager model: a soft cloth body, a head and two arms, no face. The arms
 * swing when the villager walks and the head turns a little at rest.
 */

import * as THREE from 'three';
import { PALETTE, type PaletteKey } from '../art/palette';

interface VillagerParts {
  body?: THREE.Object3D;
  head?: THREE.Object3D;
  arms?: THREE.Object3D[];
}

function material(key: PaletteKey): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(PALETTE[key]) });
}

function box(width: number, height: number, depth: number, key: PaletteKey, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material(key));
  mesh.position.set(x, y, z);
  return mesh;
}

/** Cloth colours, one per villager, all soft and warm. */
const CLOTH: readonly PaletteKey[] = ['bark', 'leafDeep', 'slate'];

export function createVillagerModel(index = 0): THREE.Group {
  const group = new THREE.Group();
  const cloth = CLOTH[index % CLOTH.length] ?? 'bark';
  const body = new THREE.Group();
  // Tunic, belt and legs: three boxes, so the figure reads at a distance.
  body.add(box(0.5, 0.62, 0.32, cloth, 0, 0.95, 0));
  body.add(box(0.52, 0.1, 0.34, 'barkDeep', 0, 0.66, 0));
  body.add(box(0.18, 0.34, 0.2, 'slate', -0.12, 0.34, 0));
  body.add(box(0.18, 0.34, 0.2, 'slate', 0.12, 0.34, 0));
  const head = new THREE.Group();
  head.position.set(0, 1.42, 0);
  head.add(box(0.42, 0.4, 0.4, 'sandLight', 0, 0, 0));
  head.add(box(0.46, 0.12, 0.44, cloth, 0, 0.24, 0));
  body.add(head);
  const arms: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.32, 1.2, 0);
    pivot.add(box(0.14, 0.5, 0.16, cloth, 0, -0.25, 0));
    pivot.add(box(0.13, 0.12, 0.15, 'sandLight', 0, -0.52, 0));
    body.add(pivot);
    arms.push(pivot);
  }
  group.add(body);
  group.userData.parts = { body, head, arms } satisfies VillagerParts;
  return group;
}

export function animateVillagerModel(group: THREE.Group, time: number, moving: boolean): void {
  const parts = group.userData.parts as VillagerParts | undefined;
  if (!parts) return;
  const swing = moving ? Math.sin(time * 7) * 0.5 : 0;
  if (parts.arms) {
    parts.arms[0]!.rotation.x = swing;
    parts.arms[1]!.rotation.x = -swing;
  }
  if (parts.body) parts.body.position.y = moving ? Math.abs(Math.sin(time * 7)) * 0.04 : 0;
  if (parts.head) parts.head.rotation.y = moving ? 0 : Math.sin(time * 0.5 + group.id) * 0.4;
}
