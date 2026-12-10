/**
 * Shader pack registry. Four original looks, each changing the world shader,
 * the sky and the water together. The settings UI only sees ids and labels.
 */

import type { ShaderPackId } from '../contracts';
import type { PaletteKey } from '../art/palette';

export type ActiveShaderPackId = 'stylized' | 'painterly' | 'vibrant' | 'retro';

export interface ShaderPackDefinition {
  readonly id: ActiveShaderPackId;
  readonly label: string;
  readonly hint: string;
  /** 0 stylized, 1 painterly, 2 flat/vibrant, 3 retro. */
  readonly style: number;
  readonly saturation: number;
  readonly contrast: number;
  /** 0 keeps continuous colour; >1 quantizes each channel into this many steps. */
  readonly posterize: number;
  /** Extra post dither added by the final grade. */
  readonly dither: number;
  readonly wind: number;
  readonly cloudCover: number;
  readonly cloudSpeed: number;
  readonly skyVividness: number;
  readonly waterWave: number;
  readonly waterClarity: number;
  readonly reflection: number;
  readonly shallow: PaletteKey;
  readonly mid: PaletteKey;
  readonly deep: PaletteKey;
  readonly foam: PaletteKey;
  readonly pixelScale: number;
}

export const SHADER_PACKS: readonly ShaderPackDefinition[] = [
  {
    id: 'stylized',
    label: 'Stylized',
    hint: 'Reference look: warm sun, turquoise water',
    style: 0,
    saturation: 1.06,
    contrast: 1.06,
    posterize: 0,
    dither: 0,
    wind: 1,
    cloudCover: 0.14,
    cloudSpeed: 1,
    skyVividness: 1.1,
    waterWave: 1,
    waterClarity: 1,
    reflection: 0.28,
    shallow: 'waterShallow',
    mid: 'water',
    deep: 'waterDeep',
    foam: 'foam',
    pixelScale: 1,
  },
  {
    id: 'painterly',
    label: 'Painterly',
    hint: 'Soft bands, warm brushy sky',
    style: 1,
    saturation: 1.06,
    contrast: 1.03,
    posterize: 18,
    dither: 0.03,
    wind: 1.2,
    cloudCover: 0.5,
    cloudSpeed: 0.55,
    skyVividness: 1.08,
    waterWave: 0.8,
    waterClarity: 0.8,
    reflection: 0.28,
    shallow: 'waterShallow',
    mid: 'water',
    deep: 'waterDeep',
    foam: 'paper',
    pixelScale: 0.9,
  },
  {
    id: 'vibrant',
    label: 'Flat / Vibrant',
    hint: 'Flat sun, loud colour blocks',
    style: 2,
    saturation: 1.16,
    contrast: 1.05,
    posterize: 0,
    dither: 0,
    wind: 0.9,
    cloudCover: 0.32,
    cloudSpeed: 1.3,
    skyVividness: 1.16,
    waterWave: 1.1,
    waterClarity: 1.25,
    reflection: 0.62,
    shallow: 'crystal',
    mid: 'waterShallow',
    deep: 'water',
    foam: 'paper',
    pixelScale: 1,
  },
  {
    id: 'retro',
    label: 'Retro / Pixel',
    hint: 'Low resolution, limited palette',
    style: 3,
    saturation: 1.04,
    contrast: 1.04,
    posterize: 8,
    dither: 0.07,
    wind: 0.7,
    cloudCover: 0.25,
    cloudSpeed: 0.8,
    skyVividness: 1.04,
    waterWave: 0.5,
    waterClarity: 1.1,
    reflection: 0.25,
    shallow: 'waterShallow',
    mid: 'water',
    deep: 'waterDeep',
    foam: 'foam',
    pixelScale: 0.55,
  },
];

/** 'flat' was the phase 2 name for the loud flat look. Keep it working. */
export function resolveShaderPack(id: ShaderPackId): ShaderPackDefinition {
  if (id === 'flat') return SHADER_PACKS.find((pack) => pack.id === 'vibrant') ?? SHADER_PACKS[0]!;
  return SHADER_PACKS.find((pack) => pack.id === id) ?? SHADER_PACKS[0]!;
}
