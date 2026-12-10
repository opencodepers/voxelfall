/**
 * Texture pack atlas.
 *
 * The shipped art is a small sheet (public/pack/pixel-perfection.png) of 16x16
 * tiles taken from Pixel Perfection Fidelity by XSSheep (CC BY 4.0). This file
 * pastes those tiles into the same 58-cell layout the handcrafted atlas uses,
 * copying edge pixels into the 8 px gutter and building mips cell by cell, so
 * the mesh indices, the gutters and the seam-free edges all stay as they were.
 *
 * Cells with no pack tile keep the handcrafted pixels (crystal, ember ore).
 */

import { buildAtlas, buildAtlasMips, type BuiltAtlas } from './atlas';
import {
  ATLAS_CELL,
  ATLAS_COLUMNS,
  ATLAS_HEIGHT,
  ATLAS_ROWS,
  ATLAS_TILE_KEYS,
  ATLAS_WIDTH,
  TILE_PADDING,
  TILE_SIZE,
  tileIndex,
  tileOrigin,
} from './atlas-layout';
import { PACK_SHEET_COLUMNS, PACK_SHEET_FILE, PACK_TILE_SIZE, PACK_SHEET_KEYS } from './pack/manifest';
import type { TextureKey, TextureTile } from '../contracts';

/** Raw pixels of the pack sheet: a grid of TILE_SIZE tiles. */
export interface PackSheet {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/**
 * Copy one 16x16 sheet tile into an atlas cell. Gutter pixels repeat the tile
 * edge, exactly like the handcrafted blit, so mip levels never pull a
 * neighbour into the cell.
 */
function blitSheetTile(
  image: Uint8Array,
  sheet: PackSheet,
  slot: number,
  cellX: number,
  cellY: number,
): void {
  const sourceX = (slot % PACK_SHEET_COLUMNS) * PACK_TILE_SIZE;
  const sourceY = Math.floor(slot / PACK_SHEET_COLUMNS) * PACK_TILE_SIZE;
  for (let y = -TILE_PADDING; y < TILE_SIZE + TILE_PADDING; y += 1) {
    const sy = sourceY + clamp(y, 0, PACK_TILE_SIZE - 1);
    for (let x = -TILE_PADDING; x < TILE_SIZE + TILE_PADDING; x += 1) {
      const sx = sourceX + clamp(x, 0, PACK_TILE_SIZE - 1);
      const from = (sx + sy * sheet.width) * 4;
      const to = (cellX + TILE_PADDING + x + (cellY + TILE_PADDING + y) * ATLAS_WIDTH) * 4;
      image[to] = sheet.data[from] ?? 0;
      image[to + 1] = sheet.data[from + 1] ?? 0;
      image[to + 2] = sheet.data[from + 2] ?? 0;
      image[to + 3] = sheet.data[from + 3] ?? 255;
    }
  }
}

/** Pack pixels over the handcrafted atlas. Same size, same keys, same mips. */
export function composePackAtlas(sheet: PackSheet, base: BuiltAtlas = buildAtlas()): BuiltAtlas {
  if (PACK_TILE_SIZE !== TILE_SIZE) {
    throw new Error(`Pack sheet tiles must be ${TILE_SIZE}px, got ${PACK_TILE_SIZE}px.`);
  }
  if (sheet.width < PACK_SHEET_COLUMNS * PACK_TILE_SIZE) {
    throw new Error('Pack sheet is narrower than its column count.');
  }

  const image = new Uint8Array(base.imageData);
  const slots = Math.floor(sheet.width / PACK_TILE_SIZE) * Math.floor(sheet.height / PACK_TILE_SIZE);
  PACK_SHEET_KEYS.forEach((key, slot) => {
    if (slot >= slots) return;
    const origin = tileOrigin(tileIndex(key));
    blitSheetTile(image, sheet, slot, origin.x, origin.y);
  });

  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_WIDTH;
  canvas.height = ATLAS_HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Atlas: 2D canvas is not available.');
  const imageData = context.createImageData(ATLAS_WIDTH, ATLAS_HEIGHT);
  imageData.data.set(image);
  context.putImageData(imageData, 0, 0);

  const tiles: TextureTile[] = ATLAS_TILE_KEYS.map((key, index) => {
    const { x, y } = tileOrigin(index);
    return { key: key as TextureKey, index, x, y, width: ATLAS_CELL, height: ATLAS_CELL };
  });

  const mipmaps = buildAtlasMips(image, ATLAS_WIDTH, ATLAS_HEIGHT, ATLAS_CELL);
  const previewCache = new Map<string, string>();
  const byKey = new Map(tiles.map((entry) => [entry.key, entry]));

  return {
    imageData: image,
    width: ATLAS_WIDTH,
    height: ATLAS_HEIGHT,
    tileSize: TILE_SIZE,
    padding: TILE_PADDING,
    columns: ATLAS_COLUMNS,
    rows: ATLAS_ROWS,
    tiles,
    canvas,
    mipmaps,
    previewUrl(key: TextureKey, scale = 4): string {
      const cached = previewCache.get(`${key}:${scale}`);
      if (cached) return cached;
      const entry = byKey.get(key);
      if (!entry) return '';
      const preview = document.createElement('canvas');
      preview.width = TILE_SIZE * scale;
      preview.height = TILE_SIZE * scale;
      const previewContext = preview.getContext('2d');
      if (!previewContext) return '';
      previewContext.imageSmoothingEnabled = false;
      previewContext.drawImage(
        canvas,
        entry.x + TILE_PADDING,
        entry.y + TILE_PADDING,
        TILE_SIZE,
        TILE_SIZE,
        0,
        0,
        TILE_SIZE * scale,
        TILE_SIZE * scale,
      );
      const url = preview.toDataURL('image/png');
      previewCache.set(`${key}:${scale}`, url);
      return url;
    },
  };
}

async function readSheet(url: string): Promise<PackSheet | null> {
  const response = await fetch(url);
  if (!response.ok) return null;
  const blob = await response.blob();
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.imageSmoothingEnabled = false;
    context.drawImage(bitmap, 0, 0);
    const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height);
    return { width: bitmap.width, height: bitmap.height, data: new Uint8Array(pixels.data) };
  } finally {
    bitmap.close();
  }
}

/**
 * Load the pack sheet next to index.html and compose it over the handcrafted
 * atlas. Returns null when the sheet is missing, so the caller can fall back.
 */
export async function loadPackAtlas(base: BuiltAtlas): Promise<BuiltAtlas | null> {
  try {
    const directory = new URL('.', document.baseURI);
    const sheet = await readSheet(new URL(`pack/${PACK_SHEET_FILE}`, directory).href);
    if (!sheet) return null;
    if (sheet.width % PACK_TILE_SIZE !== 0 || sheet.height % PACK_TILE_SIZE !== 0) return null;
    return composePackAtlas(sheet, base);
  } catch (error) {
    console.warn('VOXELFALL: texture pack did not load, keeping the handcrafted atlas.', error);
    return null;
  }
}
