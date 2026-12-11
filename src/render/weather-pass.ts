/**
 * Weather pass: the wind, the wet ground and the storm gloom, applied to the
 * live renderer materials just before a frame is drawn.
 *
 * The renderer keeps its materials private, so this reads them through a small
 * structural view. It allocates nothing per frame.
 */

import * as THREE from 'three';
import { PALETTE } from '../art/palette';
import { weather } from '../game/weather';

interface WeatherView {
  material?: THREE.ShaderMaterial | null;
  skyMaterial?: THREE.ShaderMaterial | null;
  scene?: THREE.Scene;
  renderer?: THREE.WebGLRenderer | null;
  config?: { sway: number };
  pack?: { wind: number };
}

const gloomColor = new THREE.Color(PALETTE.mist);

export function applyWeatherPass(target: unknown): void {
  const view = target as WeatherView;
  const wind = weather.wind;
  const wet = weather.wet;
  const gloom = weather.gloom;

  const terrain = view.material;
  if (terrain) {
    const uniforms = terrain.uniforms;
    if (uniforms['uWind']) {
      uniforms['uWind'].value = (view.config?.sway ?? 1) * (view.pack?.wind ?? 1) * (0.55 + wind * 1.5);
    }
    // The wet uniform is added on the first pass; the shader declares it.
    if (!uniforms['uWet']) uniforms['uWet'] = { value: 0 };
    uniforms['uWet'].value = wet;
    if (gloom > 0.001) {
      (uniforms['uSunColor']?.value as THREE.Color | undefined)?.multiplyScalar(1 - gloom * 0.45);
      (uniforms['uAmbient']?.value as THREE.Color | undefined)?.lerp(gloomColor, gloom * 0.5);
      (uniforms['uFogColor']?.value as THREE.Color | undefined)?.lerp(gloomColor, gloom * 0.6);
    }
  }

  const sky = view.skyMaterial;
  if (sky && gloom > 0.001) {
    const uniforms = sky.uniforms;
    (uniforms['uZenith']?.value as THREE.Color | undefined)?.lerp(gloomColor, gloom * 0.62);
    (uniforms['uHorizon']?.value as THREE.Color | undefined)?.lerp(gloomColor, gloom * 0.7);
    (uniforms['uSunColor']?.value as THREE.Color | undefined)?.multiplyScalar(1 - gloom * 0.5);
    (uniforms['uCloudColor']?.value as THREE.Color | undefined)?.lerp(gloomColor, gloom * 0.55);
  }

  const scene = view.scene;
  if (scene && gloom > 0.001 && scene.background instanceof THREE.Color) {
    scene.background.lerp(gloomColor, gloom * 0.6);
    view.renderer?.setClearColor(scene.background, 1);
  }
}
