/**
 * One small cube for a dust, splash or break particle. The colour comes from
 * the palette key in the particle kind, so the pool stays free of Three.js.
 */

import * as THREE from 'three';
import { PALETTE, type PaletteKey } from '../art/palette';

export function createParticleModel(key: string): THREE.Group {
  const colour = key in PALETTE ? PALETTE[key as PaletteKey] : PALETTE.paper;
  const group = new THREE.Group();
  // Chimney smoke reads as a soft puff, so it is drawn larger than a chip.
  const size = key === 'particle:mist' ? 0.3 : 0.12;
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(size, size, size),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(colour) }),
  );
  group.add(mesh);
  return group;
}
