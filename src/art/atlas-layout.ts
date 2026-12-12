/**
 * Atlas layout shared by the main thread and the workers.
 *
 * Workers need tile indices, not pixels, so this file has no DOM and no palette
 * imports. src/art/atlas.ts paints the pixels using exactly this layout.
 *
 * Families that repeat on the ground and on village walls carry four variants,
 * so a block face can pick a different tile by its world position. Every cell
 * has a wide gutter of copied edge pixels, which keeps mip levels inside their
 * own cell.
 */

export const TILE_SIZE = 16;
/** Gutter of duplicated edge pixels around every tile. */
export const TILE_PADDING = 8;
export const ATLAS_COLUMNS = 4;
export const ATLAS_CELL = TILE_SIZE + TILE_PADDING * 2;

/** Base tile keys, one painter each. */
export const BASE_TILE_KEYS = [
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
  'torch-flame',
] as const;

export type TileKey = (typeof BASE_TILE_KEYS)[number];

/** Tile families with per-block variants: the surfaces that repeat. */
export const VARIANT_FAMILIES: readonly TileKey[] = [
  'grass-top',
  'grass-side',
  'soil',
  'stone',
  'sand',
  'bark',
  'planks',
  'leaves',
  'cherry-leaves',
  'cherry-bark',
];

/** Number of painted variants per family. */
export const VARIANT_COUNT = 4;

/** Base key of a variant tile, e.g. 'grass-top#2' -> 'grass-top'. */
export function baseTileKey(key: string): string {
  const hash = key.indexOf('#');
  return hash < 0 ? key : key.slice(0, hash);
}

/** Variant number of a tile key, 0 for the base tile. */
export function variantOfKey(key: string): number {
  const hash = key.indexOf('#');
  if (hash < 0) return 0;
  return Number.parseInt(key.slice(hash + 1), 10) || 0;
}

/** One tile key per atlas cell, variants next to their base tile. */
export const ATLAS_TILE_KEYS: readonly string[] = BASE_TILE_KEYS.flatMap((key) => {
  if (!VARIANT_FAMILIES.includes(key)) return [key];
  const keys: string[] = [];
  for (let variant = 0; variant < VARIANT_COUNT; variant += 1) {
    keys.push(variant === 0 ? key : `${key}#${variant}`);
  }
  return keys;
});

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

/** Stable 0..1 hash of a block's world position. Same input, same output. */
export function hashBlock(x: number, y: number, z: number, salt: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1274126177) ^ Math.imul(salt | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 2654435761);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/**
 * Atlas tile index for one block face. The hash picks one of the family
 * variants, so two neighbouring blocks almost never share a tile.
 */
export function variantTileIndex(key: string, seed: number): number {
  if (!VARIANT_FAMILIES.includes(baseTileKey(key) as TileKey)) return tileIndex(key);
  const variant = Math.min(VARIANT_COUNT - 1, Math.max(0, Math.floor(seed * VARIANT_COUNT)));
  return tileIndex(variant === 0 ? baseTileKey(key) : `${baseTileKey(key)}#${variant}`);
}

/**
 * Flip and quarter-turn code for a block face, 0..7. Side faces and plants
 * only mirror: a quarter turn would move the grass band of a side tile to the
 * side of the block.
 */
export function tileOrientation(seed: number, allowTurns = true): number {
  if (!allowTurns) return seed < 0.5 ? 0 : 4;
  return Math.min(7, Math.max(0, Math.floor(seed * 8)));
}

/**
 * Mask kind written to the mesh: 0 coloured art, 1 grass mask, 2 leaf mask.
 * The pack ships these tiles grey and the shader colours them by biome, the
 * way the pack's own game does. Everything else keeps its painted colour.
 */
export function maskKind(key: string): number {
  const base = baseTileKey(key);
  if (base === 'grass-top') return 1;
  if (base === 'leaves') return 2;
  return 0;
}

/**
 * Tint family written to the mesh: 0 none, 1 meadow grass, 2 foliage,
 * 3 earth, sand, stone and timber. The shader turns this into a strength.
 */
export function tintFamily(key: string): number {
  const base = baseTileKey(key);
  if (base === 'grass-top' || base === 'grass-side' || base === 'wildflowers') return 1;
  if (base === 'leaves' || base === 'cherry-leaves' || base === 'moss-stone') return 2;
  if (base === 'soil' || base === 'sand' || base === 'stone' || base === 'gravel' || base === 'planks' || base === 'bark' || base === 'cherry-bark' || base === 'snow') {
    return 3;
  }
  return 0;
}
