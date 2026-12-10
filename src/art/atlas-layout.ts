/**
 * Atlas layout shared by the main thread and the workers.
 *
 * Workers need tile indices, not pixels, so this file has no DOM and no palette
 * imports. src/art/atlas.ts paints the pixels using exactly this layout.
 */

export const TILE_SIZE = 16;
/** Gutter of duplicated edge pixels around every tile. */
export const TILE_PADDING = 2;
export const ATLAS_COLUMNS = 4;
export const ATLAS_CELL = TILE_SIZE + TILE_PADDING * 2;

export const ATLAS_TILE_KEYS = [
  'grass-top',
  'grass-side',
  'soil',
  'stone',
  'basalt',
  'sand',
  'sandstone',
  'snow',
  'snow-side',
  'gravel',
  'bark',
  'cherry-bark',
  'planks',
  'leaves',
  'cherry-leaves',
  'glass',
  'crystal',
  'water',
  'lava',
  'torch',
  'wildflowers',
  'moss-stone',
  'ember-ore',
  'coal-ore',
  'iron-ore',
  'bedrock',
  'cactus-side',
  'cactus-top',
] as const;

export type TileKey = (typeof ATLAS_TILE_KEYS)[number];

export const ATLAS_ROWS = Math.ceil(ATLAS_TILE_KEYS.length / ATLAS_COLUMNS);
export const ATLAS_WIDTH = ATLAS_COLUMNS * ATLAS_CELL;
export const ATLAS_HEIGHT = ATLAS_ROWS * ATLAS_CELL;

const TILE_INDEX: ReadonlyMap<string, number> = new Map(
  ATLAS_TILE_KEYS.map((key, index) => [key as string, index]),
);

export function tileIndex(key: string): number {
  const index = TILE_INDEX.get(key);
  if (index === undefined) {
    throw new Error(`Unknown atlas tile: ${key}`);
  }
  return index;
}

export function hasTile(key: string): boolean {
  return TILE_INDEX.has(key);
}

/** Top-left pixel corner of a cell, gutter included. */
export function tileOrigin(index: number): { x: number; y: number } {
  const col = index % ATLAS_COLUMNS;
  const row = Math.floor(index / ATLAS_COLUMNS);
  return { x: col * ATLAS_CELL, y: row * ATLAS_CELL };
}
