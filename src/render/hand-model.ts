/**
 * First-person hand: a small palm, a short arm and a sleeve. The feel module
 * lifts it into view only during a break or place swing.
 */

import * as THREE from 'three';
import { PALETTE, type PaletteKey } from '../art/palette';

function box(
  width: number,
  height: number,
  depth: number,
  key: PaletteKey,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(PALETTE[key]) }),
  );
  mesh.position.set(x, y, z);
  return mesh;
}

export function createHandModel(): THREE.Group {
  const group = new THREE.Group();
  group.add(box(0.1, 0.1, 0.14, 'sand', 0, 0, 0));
  group.add(box(0.08, 0.08, 0.16, 'sand', 0, -0.04, 0.12));
  group.add(box(0.1, 0.1, 0.1, 'slate', 0, -0.05, 0.22));
  group.add(box(0.03, 0.05, 0.06, 'sand', 0.05, 0.03, -0.06));
  group.scale.setScalar(0.8);
  return group;
}
