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
  updateEnvironment?: (timeOfDay: number, elapsed: number) => void;
}

const gloomColor = new THREE.Color(PALETTE.mist);
/** Views already wrapped, so the environment hook is installed once. */
const hooked = new WeakSet<object>();

/**
 * The renderer rebuilds the sky colours every frame, so the gloom must land
 * after that rebuild and before the draw. The pass wraps the renderer's own
 * environment step once, which keeps the renderer file untouched.
 */
function hookEnvironment(view: WeatherView): void {
  const original = view.updateEnvironment;
  if (!original || hooked.has(view)) return;
  hooked.add(view);
  view.updateEnvironment = function patched(this: WeatherView, timeOfDay: number, elapsed: number) {
    original.call(this, timeOfDay, elapsed);
    applyGloom(this);
  };
}

/** Grey the sky, the light and the fog while a storm or rain is running. */
function applyGloom(view: WeatherView): void {
  const gloom = weather.gloom;
  if (gloom <= 0.001) return;
  const sky = view.skyMaterial;
  if (sky) {
    const uniforms = sky.uniforms;
    (uniforms['uZenith']?.value as THREE.Color | undefined)?.lerp(gloomColor, gloom * 0.62);
    (uniforms['uHorizon']?.value as THREE.Color | undefined)?.lerp(gloomColor, gloom * 0.7);
    (uniforms['uSunColor']?.value as THREE.Color | undefined)?.multiplyScalar(1 - gloom * 0.5);
    (uniforms['uCloudColor']?.value as THREE.Color | undefined)?.lerp(gloomColor, gloom * 0.55);
  }
  const terrain = view.material;
  if (terrain) {
    const uniforms = terrain.uniforms;
    (uniforms['uSunColor']?.value as THREE.Color | undefined)?.multiplyScalar(1 - gloom * 0.45);
    (uniforms['uAmbient']?.value as THREE.Color | undefined)?.lerp(gloomColor, gloom * 0.5);
    (uniforms['uFogColor']?.value as THREE.Color | undefined)?.lerp(gloomColor, gloom * 0.6);
  }
  const scene = view.scene;
  if (scene && scene.background instanceof THREE.Color) {
    scene.background.lerp(gloomColor, gloom * 0.6);
    view.renderer?.setClearColor(scene.background, 1);
  }
}

export function applyWeatherPass(target: unknown): void {
  const view = target as WeatherView;
  hookEnvironment(view);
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
    if (gloom > 0.001) applyGloom(view);
  }
}
