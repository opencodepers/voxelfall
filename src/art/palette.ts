/**
 * VOXELFALL master palette - phase 2.
 *
 * Exactly 48 colours, retuned for the reference art direction: saturated
 * yellow-green grass, turquoise-to-cobalt water, blossom pink, golden-hour sky
 * and warm neutrals. Every colour in the game comes from here. No hex literals
 * exist outside this file.
 */

export const PALETTE = {
  // --- Ink and neutrals (UI base, outlines, deep stone) -------------------
  void: '#070d17',
  ink: '#101b2b',
  shadow: '#1c2b3d',
  slate: '#2c3f53',
  ash: '#43596b',
  steel: '#5f7685',
  fog: '#8196a2',
  mist: '#c6d9df',
  paper: '#fff7e8',
  chalk: '#eff8f8',

  // --- Sky, sun and cloud -------------------------------------------------
  sunGold: '#ffd36b',
  skyTop: '#3d93e4',
  skyLow: '#cdefff',
  sunsetOrange: '#ff8a4a',
  sunsetPink: '#ffaec2',
  cloudPink: '#ffd0c6',

  // --- Grass and green foliage -------------------------------------------
  grassDeep: '#3c7a28',
  grass: '#6fb62f',
  grassBright: '#a8e34c',
  leafDeep: '#22603a',
  leaf: '#3f9140',
  leafLight: '#79c94c',
  fern: '#b4e46e',

  // --- Cherry blossom -----------------------------------------------------
  blossomDeep: '#c56a9a',
  blossom: '#ec90bc',
  blossomLight: '#ffc4dc',
  petal: '#ffe2ee',

  // --- Timber -------------------------------------------------------------
  barkDeep: '#3b2a1e',
  bark: '#5c402b',
  cherryBark: '#e3c7b6',

  // --- Earth and sand -----------------------------------------------------
  soilDeep: '#49331f',
  soil: '#6c4c2e',
  sand: '#e8d49a',
  sandLight: '#f7edc8',

  // --- Stone, gravel and snow --------------------------------------------
  stoneDeep: '#39434e',
  stone: '#596874',
  stoneLight: '#84959e',
  gravel: '#8b8274',
  snow: '#f4fbfd',
  snowShadow: '#c8dee8',

  // --- Water --------------------------------------------------------------
  waterDeep: '#0a4e79',
  water: '#1790ae',
  waterShallow: '#49cfcf',
  foam: '#eafffb',

  // --- Accent, glow and ore ----------------------------------------------
  ember: '#ffb43d',
  emberDeep: '#c06b1c',
  emberLight: '#ffe49a',
  crystal: '#6fe3d2',
} as const;

/**
 * Meadow tint ramp. The terrain shader blends block albedo toward these stops
 * with a slow world noise, so a wide field has patches of darker, cooler and
 * lighter, yellower turf. Palette keys only: no new colours.
 */
export const TINT_RAMP = ['leafDeep', 'grass', 'grassBright', 'fern'] as const satisfies readonly PaletteKey[];

export type PaletteKey = keyof typeof PALETTE;

export const PALETTE_KEYS = Object.keys(PALETTE) as readonly PaletteKey[];

export function isPaletteKey(value: string): value is PaletteKey {
  return value in PALETTE;
}

export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

export function hexToRgb(hex: string): Rgb {
  const clean = hex.replace('#', '');
  return {
    r: Number.parseInt(clean.slice(0, 2), 16),
    g: Number.parseInt(clean.slice(2, 4), 16),
    b: Number.parseInt(clean.slice(4, 6), 16),
  };
}

export function paletteRgb(key: PaletteKey): Rgb {
  return hexToRgb(PALETTE[key]);
}
