/**
 * One small cube for a dust, splash or break particle. The colour comes from
 * the palette key in the particle kind, so the pool stays free of Three.js.
 */

import * as THREE from 'three';
import { PALETTE, type PaletteKey } from '../art/palette';

export function createParticleModel(key: string): THREE.Group {
  const colour = key in PALETTE ? PALETTE[key as PaletteKey] : PALETTE.paper;
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.12, 0.12),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(colour) }),
  );
  group.add(mesh);
  return group;
}
