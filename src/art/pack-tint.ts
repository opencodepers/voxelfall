/**
 * Colour work for the pack sheet, done once when the atlas is composed.
 *
 * Pixel Perfection ships grass tops and oak leaves as grey masks, and its
 * grass side overlay and short grass are grey too. The game colours them the
 * way the pack's own game does: the masks take a biome colour in the shader,
 * and the two flattened tiles (grass side, wildflowers) take the meadow colour
 * here, because their dirt and flower pixels must stay as they are.
 *
 * The same pass matches every variant to its family's mean brightness, so no
 * block stands out from its neighbours.
 *
 * No DOM and no canvas: this runs on plain 16x16 RGBA buffers.
 */

import { baseTileKey, maskKind } from './atlas-layout';
import { hexToRgb, PALETTE, type Rgb } from './palette';

/** Linear mean every runtime-tinted mask is normalised to. */
export const MASK_LUMA = 0.25;

/** Meadow grass, the colour baked into the grass side and the flower grass. */
const MEADOW_GRASS: Rgb = hexToRgb(PALETTE.grass);

export interface PackTilePixels {
  readonly key: string;
  readonly data: Uint8Array;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function toLinear(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function toSrgb(value: number): number {
  const c = clamp(value, 0, 1);
  const encoded = c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.round(encoded * 255);
}

function luma(data: Uint8Array, offset: number): number {
  return (
    0.2126 * toLinear(data[offset] ?? 0) +
    0.7152 * toLinear(data[offset + 1] ?? 0) +
    0.0722 * toLinear(data[offset + 2] ?? 0)
  );
}

/** Mean linear luminance of the opaque pixels. */
export function tileLuma(data: Uint8Array): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if ((data[i + 3] ?? 0) < 128) continue;
    sum += luma(data, i);
    count += 1;
  }
  return count === 0 ? 0 : sum / count;
}

/** Scale a tile in linear light so its mean luminance becomes `target`. */
function scaleToLuma(data: Uint8Array, target: number): void {
  const current = tileLuma(data);
  if (current <= 0.0001 || target <= 0) return;
  const factor = target / current;
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c += 1) {
      data[i + c] = toSrgb(toLinear(data[i + c] ?? 0) * factor);
    }
  }
}

/**
 * Colour the grey pixels of a flattened tile with `colour`, keeping the mask's
 * own light and dark pixels. The pack's grey masks lean blue (blue above
 * green); the dirt and the poppy under them lean warm, so the blue-green
 * difference separates them without touching the art.
 */
function tintGreyPixels(data: Uint8Array, colour: Rgb): void {
  const weights = new Float32Array(data.length / 4);
  let sum = 0;
  let count = 0;
  for (let i = 0, pixel = 0; i < data.length; i += 4, pixel += 1) {
    const weight = clamp(((data[i + 2] ?? 0) - (data[i + 1] ?? 0) + 6) / 12, 0, 1);
    weights[pixel] = weight;
    if (weight > 0.5 && (data[i + 3] ?? 0) > 90) {
      sum += luma(data, i);
      count += 1;
    }
  }
  if (count === 0) return;
  const mean = sum / count;
  const target = [toLinear(colour.r), toLinear(colour.g), toLinear(colour.b)];
  for (let i = 0, pixel = 0; i < data.length; i += 4, pixel += 1) {
    const weight = weights[pixel] ?? 0;
    if (weight <= 0) continue;
    const scale = luma(data, i) / mean;
    for (let c = 0; c < 3; c += 1) {
      const tinted = toSrgb((target[c] ?? 0) * scale);
      data[i + c] = Math.round((data[i + c] ?? 0) + (tinted - (data[i + c] ?? 0)) * weight);
    }
  }
}

/**
 * Prepare every pack tile for the atlas: normalise the runtime masks, colour
 * the two flattened grey tiles, then match each variant to its family mean.
 * Returns new buffers; the input is left alone.
 */
export function preparePackTiles(tiles: readonly PackTilePixels[]): Map<string, Uint8Array> {
  const prepared = new Map<string, Uint8Array>();
  for (const tile of tiles) {
    const data = new Uint8Array(tile.data);
    const mask = maskKind(tile.key);
    const base = baseTileKey(tile.key);
    if (mask > 0) scaleToLuma(data, MASK_LUMA);
    else if (base === 'grass-side' || base === 'wildflowers') tintGreyPixels(data, MEADOW_GRASS);
    prepared.set(tile.key, data);
  }

  const families = new Map<string, string[]>();
  for (const tile of tiles) {
    const base = baseTileKey(tile.key);
    if (maskKind(tile.key) > 0) continue;
    const list = families.get(base) ?? [];
    list.push(tile.key);
    families.set(base, list);
  }
  for (const keys of families.values()) {
    if (keys.length < 2) continue;
    const buffers = keys.map((key) => prepared.get(key)).filter((data): data is Uint8Array => data !== undefined);
    if (buffers.length < 2) continue;
    const target = buffers.reduce((sum, data) => sum + tileLuma(data), 0) / buffers.length;
    for (const data of buffers) scaleToLuma(data, target);
  }
  return prepared;
}
