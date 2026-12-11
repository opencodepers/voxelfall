/**
 * One small cube for a dust, splash, smoke or glow particle. The colour comes
 * from the palette key in the particle kind, so the pool stays free of Three.
 */

import * as THREE from 'three';
import { PALETTE, type PaletteKey } from '../art/palette';
import { SMOKE_SIZE } from '../game/chimney-smoke';

export function createParticleModel(key: string): THREE.Group {
  const colour = key in PALETTE ? PALETTE[key as PaletteKey] : PALETTE.paper;
  const group = new THREE.Group();
  // Smoke is a soft puff and warm light is a small mote; chips stay tiny.
  const size = key === 'particle:fog' ? SMOKE_SIZE : key === 'particle:sunGold' ? 0.2 : 0.12;
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(size, size, size),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(colour) }),
  );
  group.add(mesh);
  return group;
}
