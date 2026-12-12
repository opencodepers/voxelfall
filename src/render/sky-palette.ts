/**
 * Sky palette: every time-of-day colour in one place.
 *
 * The sky dome, the terrain light, the water and the fog all read their colours
 * from here, so dawn, noon, dusk and night change in one module. The renderer
 * keeps only the sun direction and copies these values into its uniforms.
 *
 * Colours are reused objects, written in place: a frame allocates nothing.
 */

import * as THREE from 'three';
import { PALETTE } from '../art/palette';

export interface SkyColours {
  zenith: THREE.Color;
  horizon: THREE.Color;
  sun: THREE.Color;
  ambient: THREE.Color;
  cloud: THREE.Color;
  waterSky: THREE.Color;
  background: THREE.Color;
  /** 0 by day, 1 at night. */
  night: number;
  /** 1 at the horizon, 0 away from it. */
  sunset: number;
  /** Sun height, -1 to 1. */
  elevation: number;
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Noon: a warm cream horizon under a deep but soft blue. */
const day = {
  zenith: new THREE.Color(PALETTE.skyTop),
  horizon: new THREE.Color(PALETTE.skyLow),
  sun: new THREE.Color(PALETTE.paper),
  ambient: new THREE.Color(PALETTE.mist),
};

/** Golden hour: peach overhead, ember at the horizon, an orange sun. */
const sunset = {
  zenith: new THREE.Color(PALETTE.skyTop).lerp(new THREE.Color(PALETTE.sunsetPink), 0.16),
  horizon: new THREE.Color(PALETTE.emberDeep).lerp(new THREE.Color(PALETTE.sunsetOrange), 0.22),
  sun: new THREE.Color(PALETTE.ember),
  ambient: new THREE.Color(PALETTE.sunsetPink),
};

/** Night: near-black overhead, a cool shadowed horizon, a steel fill. */
const night = {
  zenith: new THREE.Color(PALETTE.void),
  horizon: new THREE.Color(PALETTE.shadow),
  sun: new THREE.Color(PALETTE.fog),
  ambient: new THREE.Color(PALETTE.steel),
};

const out: SkyColours = {
  zenith: new THREE.Color(),
  horizon: new THREE.Color(),
  sun: new THREE.Color(),
  ambient: new THREE.Color(),
  cloud: new THREE.Color(),
  waterSky: new THREE.Color(),
  background: new THREE.Color(),
  night: 0,
  sunset: 0,
  elevation: 0,
};

/**
 * Fills the shared colours for one time of day. `sunDirection` comes from the
 * renderer, which also uses it for the light and the shadow cascades.
 */
export function skyColours(sunDirection: THREE.Vector3): SkyColours {
  const elevation = sunDirection.y;
  const nightMix = smoothstep(0.02, -0.2, elevation);
  const sunsetMix = Math.max(0, 1 - Math.abs(elevation) / 0.34) * (1 - nightMix * 0.8);

  out.elevation = elevation;
  out.night = nightMix;
  out.sunset = sunsetMix;

  out.zenith.copy(day.zenith).lerp(sunset.zenith, sunsetMix * 0.86).lerp(night.zenith, nightMix);
  out.horizon.copy(day.horizon).lerp(sunset.horizon, sunsetMix * 0.92).lerp(night.horizon, nightMix);
  out.sun
    .copy(day.sun)
    .lerp(sunset.sun, smoothstep(0, 0.5, sunsetMix))
    .lerp(night.sun, nightMix);
  out.ambient.copy(day.ambient).lerp(sunset.ambient, sunsetMix * 0.7).lerp(night.ambient, nightMix);

  // Cloud: warm day cream, pink at the edges of the day, ember at golden hour.
  out.cloud
    .copy(day.sun)
    .lerp(new THREE.Color(PALETTE.cloudPink), 0.35)
    .lerp(new THREE.Color(PALETTE.sunsetPink), sunsetMix * 0.65)
    .lerp(new THREE.Color(PALETTE.emberDeep), sunsetMix * 0.5)
    .lerp(night.horizon, nightMix);

  out.waterSky.copy(out.zenith).lerp(out.horizon, 0.58);
  out.background.copy(out.horizon);

  // Light gains, then the fills: a low sun is bright and warm, night is dim.
  out.sun.multiplyScalar(1.42 - nightMix * 0.3);
  out.ambient.multiplyScalar(0.7 - nightMix * 0.08);
  return out;
}
