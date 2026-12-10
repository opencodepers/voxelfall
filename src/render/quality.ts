/**
 * Phase 3 quality presets. One source of truth for every pass and streaming
 * distance. The UI shows potato, low, high and ultra; medium remains a legacy
 * alias for high so old settings still resolve.
 */

import type { QualityPreset } from '../contracts';

export interface QualityConfig {
  readonly key: QualityPreset;
  readonly label: string;
  readonly hint: string;
  readonly renderScale: number;
  readonly pixelRatioCap: number;
  readonly shadows: boolean;
  readonly cascades: number;
  readonly shadowDistance: number;
  readonly shadowMapSize: number;
  readonly shadowSamples: number;
  readonly fogNear: number;
  readonly fogFar: number;
  readonly dither: number;
  readonly bloom: boolean;
  readonly bloomStrength: number;
  readonly bloomRadius: number;
  readonly ssao: boolean;
  readonly godrays: boolean;
  readonly waterQuality: 0 | 1 | 2;
  readonly sway: number;
  readonly viewDistance: number;
}

const potato: QualityConfig = {
  key: 'potato',
  label: 'Potato',
  hint: '60% scale, 512 shadow map, 4-chunk view',
  renderScale: 0.6,
  pixelRatioCap: 1,
  shadows: true,
  cascades: 1,
  shadowDistance: 28,
  shadowMapSize: 512,
  shadowSamples: 1,
  fogNear: 40,
  fogFar: 64,
  dither: 0.02,
  bloom: false,
  bloomStrength: 0,
  bloomRadius: 0,
  ssao: false,
  godrays: false,
  waterQuality: 0,
  sway: 0.55,
  viewDistance: 4,
};

const low: QualityConfig = {
  key: 'low',
  label: 'Low',
  hint: '85% scale, one shadow cascade',
  renderScale: 0.85,
  pixelRatioCap: 1.25,
  shadows: true,
  cascades: 1,
  shadowDistance: 36,
  shadowMapSize: 1024,
  shadowSamples: 2,
  fogNear: 62,
  fogFar: 104,
  dither: 0.025,
  bloom: false,
  bloomStrength: 0,
  bloomRadius: 0,
  ssao: false,
  godrays: false,
  waterQuality: 1,
  sway: 0.8,
  viewDistance: 7,
};

const high: QualityConfig = {
  key: 'high',
  label: 'High',
  hint: 'Full scale, one 2048 shadow cascade, bloom',
  renderScale: 1,
  pixelRatioCap: 1.75,
  shadows: true,
  cascades: 1,
  shadowDistance: 58,
  shadowMapSize: 2048,
  shadowSamples: 2,
  fogNear: 90,
  fogFar: 190,
  dither: 0.03,
  bloom: true,
  bloomStrength: 0.12,
  bloomRadius: 0.36,
  ssao: false,
  godrays: true,
  waterQuality: 2,
  sway: 1,
  viewDistance: 12,
};

const ultra: QualityConfig = {
  key: 'ultra',
  label: 'Ultra',
  hint: 'One 2048 shadow cascade, SSAO, long view',
  renderScale: 1,
  pixelRatioCap: 2,
  shadows: true,
  cascades: 1,
  shadowDistance: 64,
  shadowMapSize: 2048,
  shadowSamples: 2,
  fogNear: 95,
  fogFar: 220,
  dither: 0.03,
  bloom: true,
  bloomStrength: 0.16,
  bloomRadius: 0.4,
  ssao: true,
  godrays: true,
  waterQuality: 2,
  sway: 1.25,
  viewDistance: 14,
};

export const QUALITY_PRESETS: Readonly<Record<QualityPreset, QualityConfig>> = {
  potato,
  low,
  high,
  ultra,
  // Legacy alias: phase 2 used 'medium'. It behaves as high.
  medium: high,
};

/** The four presets exposed in settings, in increasing order. */
export const QUALITY_OPTIONS: readonly QualityConfig[] = [potato, low, high, ultra];

export function qualityConfig(preset: QualityPreset): QualityConfig {
  return QUALITY_PRESETS[preset] ?? high;
}

/**
 * Pick a starting preset. Software WebGL gets potato; phones and small
 * integrated GPUs get low; a strong desktop GPU gets high, and a very high
 * core count with a discrete GPU gets ultra.
 */
export function detectQualityPreset(): QualityPreset {
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2');
    if (!context) return 'low';
    const debug = context.getExtension('WEBGL_debug_renderer_info');
    const name = debug
      ? String(context.getParameter(debug.UNMASKED_RENDERER_WEBGL) ?? '')
      : String(context.getParameter(context.RENDERER) ?? '');
    const normalized = name.toLowerCase();
    const cores = navigator.hardwareConcurrency || 4;
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

    if (/swiftshader|llvmpipe|software|mesa offscreen/.test(normalized)) return 'potato';
    if (coarse) return 'low';
    if (/intel|uhd|iris/.test(normalized) && cores <= 8) return 'low';
    if (cores >= 12 && /rtx|radeon rx|apple m[0-9] (pro|max|ultra)/.test(normalized)) return 'ultra';
    return 'high';
  } catch {
    return 'high';
  }
}
