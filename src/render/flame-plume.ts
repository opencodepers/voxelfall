/**
 * The campfire flame: a tall animated plume of additive billboards above the
 * ember block, a white-hot core at the base, orange tips, and a thin smoke wisp
 * above. One Points object, one draw call, no texture.
 */

import * as THREE from 'three';

/** Flame billboards, plus a few smoke wisps above them. */
const FLAME_COUNT = 64;
const SMOKE_COUNT = 10;
/** How far above the ember the flame reaches, in blocks. */
const FLAME_HEIGHT = 1.05;

const VERTEX = /* glsl */ `
  attribute float aSeed;
  attribute float aSmoke;
  uniform float uTime;
  uniform float uScale;
  varying float vRise;
  varying float vSmoke;
  void main() {
    vSmoke = aSmoke;
    // Each point runs the same short cycle, offset by its seed, so the plume
    // never pulses as one sheet.
    float speed = aSmoke > 0.5 ? 0.30 : 1.05;
    float rise = fract(uTime * speed + aSeed);
    vRise = rise;
    vec3 p = position;
    float height = aSmoke > 0.5 ? 2.6 : ${FLAME_HEIGHT.toFixed(2)};
    p.y += rise * height;
    // Drift: a slow sideways wander that grows with height, so the plume leans
    // and never reads as a row of dots.
    float sway = rise * rise;
    p.x += sin(uTime * 1.9 + aSeed * 6.283) * 0.22 * sway + (aSeed - 0.5) * 0.10;
    p.z += cos(uTime * 1.5 + aSeed * 5.1) * 0.22 * sway + (aSeed - 0.5) * 0.10;
    p.x *= 1.0 - 0.35 * rise;
    p.z *= 1.0 - 0.35 * rise;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    // Big at the base, small at the tip; the smoke is broad and faint.
    // Point size in pixels. 46 puts a base point at about a fifth of a block
    // at three blocks away; 300 saturated the frame into a white slab.
    float size = aSmoke > 0.5 ? 0.9 : 1.0 - 0.7 * rise;
    gl_PointSize = uScale * size * (30.0 / max(0.4, -mv.z));
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAGMENT = /* glsl */ `
  varying float vRise;
  varying float vSmoke;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = dot(d, d);
    if (r > 0.25) discard;
    float soft = smoothstep(0.25, 0.02, r);
    // Embers, not a lamp: a warm core with a dark rim, deep orange at the base
    // and dark grey at the tip. The colours are capped below cream, so neither
    // the sun nor the lit ground can push the plume to a pale column.
    vec3 hot = vec3(1.0, 0.52, 0.11);
    vec3 mid = vec3(0.72, 0.20, 0.03);
    vec3 tip = vec3(0.15, 0.14, 0.13);
    float rise = clamp(vRise, 0.0, 1.0);
    vec3 body = mix(hot, mid, smoothstep(0.0, 0.55, rise));
    body = mix(body, tip, smoothstep(0.5, 1.0, rise));
    // A dark rim: the middle of the puff is the bright part, the edge falls off.
    float rim = smoothstep(0.02, 0.24, r);
    vec3 colour = vSmoke > 0.5 ? tip : mix(body * 0.4, body, 1.0 - rim);
    float alpha = vSmoke > 0.5
      ? 0.10 * soft
      : soft * (0.9 - 0.62 * rise) * (1.0 - rim * 0.55);
    gl_FragColor = vec4(colour, alpha);
  }
`;

export interface FlamePlume {
  readonly points: THREE.Points;
  place(spot: { x: number; y: number; z: number }): void;
  update(dt: number): void;
}

/** Build the plume at the origin; `place` puts it over an ember block. */
export function createFlamePlume(): FlamePlume {
  const total = FLAME_COUNT + SMOKE_COUNT;
  const positions = new Float32Array(total * 3);
  const seeds = new Float32Array(total);
  const smoke = new Float32Array(total);
  for (let index = 0; index < total; index += 1) {
    const isSmoke = index >= FLAME_COUNT;
    // A cone: the base is wide and the tip is narrow, and a few outer points
    // catch the light like sparks.
    const spread = isSmoke ? 0.14 : 0.2;
    const radius = Math.sqrt(Math.random()) * spread;
    const angle = Math.random() * Math.PI * 2;
    positions[index * 3] = Math.cos(angle) * radius;
    positions[index * 3 + 1] = isSmoke ? 0.9 + Math.random() * 0.4 : Math.random() * 0.25;
    positions[index * 3 + 2] = Math.sin(angle) * radius;
    seeds[index] = Math.random();
    smoke[index] = isSmoke ? 1 : 0;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute('aSmoke', new THREE.BufferAttribute(smoke, 1));

  const material = new THREE.ShaderMaterial({
    name: 'flame-plume',
    uniforms: { uTime: { value: 0 }, uScale: { value: 1 } },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    // Normal alpha, not additive: additive over lit ground washed to cream.
    blending: THREE.NormalBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'campfire-flame';
  points.frustumCulled = false;
  points.visible = false;

  return {
    points,
    place(spot) {
      points.position.set(spot.x + 0.5, spot.y + 1, spot.z + 0.5);
      points.visible = true;
    },
    update(dt) {
      material.uniforms.uTime!.value += dt;
    },
  };
}
