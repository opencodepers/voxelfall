/**
 * One small cube for a dust, splash, smoke, glow, rain, puddle or flame
 * particle. The colour comes from the palette key in the particle kind, so the
 * pool stays free of Three.
 *
 * The renderer passes the kind without its `particle:` prefix, so the keys here
 * are bare names: 'fog', 'rain', 'puddle', 'flame'.
 */

import * as THREE from 'three';
import { PALETTE, type PaletteKey } from '../art/palette';
import { SMOKE_SIZE } from '../game/chimney-smoke';

/** Particle kind to palette key. A kind with no entry falls back to paper. */
const KIND_COLOUR: Record<string, PaletteKey> = {
  grass: 'grass',
  sand: 'sand',
  bark: 'bark',
  snow: 'snow',
  crystal: 'crystal',
  stone: 'stone',
  soil: 'soil',
  fog: 'fog',
  sunGold: 'sunGold',
  rain: 'fog',
  puddle: 'water',
  flame: 'ember',
  // The warm-light mote beside a torch was drawn as an unlit sunGold cube, and
  // at close range that flat pale cube read as a cream card on the flame. It is
  // now a small warm spark, added to the frame instead of painted over it.
  glow: 'ember',
  paper: 'paper',
};

export function createParticleModel(key: string): THREE.Group {
  const colour = PALETTE[KIND_COLOUR[key] ?? 'paper'];
  const group = new THREE.Group();
  const material =
    key === 'glow'
      ? new THREE.MeshBasicMaterial({
          color: new THREE.Color(colour),
          transparent: true,
          opacity: 0.45,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      : new THREE.MeshBasicMaterial({ color: new THREE.Color(colour) });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...sizeFor(key)), material);
  group.add(mesh);
  return group;
}

/** Rain is a thin tall streak, a puddle is a flat plate, smoke is a puff. */
function sizeFor(key: string): [number, number, number] {
  if (key === 'fog') return [SMOKE_SIZE, SMOKE_SIZE, SMOKE_SIZE];
  if (key === 'rain') return [0.09, 1.8, 0.09];
  if (key === 'puddle') return [1, 0.03, 1];
  if (key === 'flame') return [0.18, 0.26, 0.18];
  if (key === 'glow') return [0.07, 0.07, 0.07];
  if (key === 'sunGold') return [0.2, 0.2, 0.2];
  return [0.12, 0.12, 0.12];
}
