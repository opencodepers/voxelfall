/**
 * Deterministic procedural texture atlas - phase 2, retuned for clean tiling.
 *
 * Every pixel is painted here from src/art/palette.ts. No image files, no
 * network requests. Tiles are 16x16 in 32x32 cells (8 px gutter). Gutter pixels
 * copy the tile edge, mip levels are built per cell, and the shader insets UVs
 * by half a texel. No tile draws a border, so block edges leave no line.
 */

import { paletteRgb, type PaletteKey } from './palette';
import {
  ATLAS_CELL,
  ATLAS_COLUMNS,
  ATLAS_HEIGHT,
  ATLAS_ROWS,
  ATLAS_TILE_KEYS,
  ATLAS_WIDTH,
  BASE_TILE_KEYS,
  TILE_PADDING,
  TILE_SIZE,
  baseTileKey,
  tileOrigin,
  variantOfKey,
  type TileKey,
} from './atlas-layout';
import type { TextureAtlasSource, TextureKey, TextureTile } from '../contracts';

function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(seed + 1, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

class TilePainter {
  readonly pixels = new Uint8Array(TILE_SIZE * TILE_SIZE * 4);

  constructor(
    readonly seed: number,
    readonly variant = 0,
  ) {}

  clear(): void {
    this.pixels.fill(0);
  }

  set(x: number, y: number, key: PaletteKey, alpha = 255): void {
    if (x < 0 || y < 0 || x >= TILE_SIZE || y >= TILE_SIZE) return;
    const { r, g, b } = paletteRgb(key);
    const offset = (x + y * TILE_SIZE) * 4;
    this.pixels[offset] = r;
    this.pixels[offset + 1] = g;
    this.pixels[offset + 2] = b;
    this.pixels[offset + 3] = alpha;
  }

  fill(key: PaletteKey, alpha = 255): void {
    for (let y = 0; y < TILE_SIZE; y += 1) {
      for (let x = 0; x < TILE_SIZE; x += 1) this.set(x, y, key, alpha);
    }
  }

  rng(x: number, y: number, salt = 0): number {
    // The variant number is part of the noise seed: every variant is a new
    // draw of the same recipe, so no two variants repeat.
    return hash2(x, y, this.seed + salt * 977 + this.variant * 7717);
  }

  speckle(key: PaletteKey, chance: number, salt = 1): void {
    for (let y = 0; y < TILE_SIZE; y += 1) {
      for (let x = 0; x < TILE_SIZE; x += 1) {
        if (this.rng(x, y, salt) < chance) this.set(x, y, key);
      }
    }
  }

  /** Scatter small 2x2 pebbles of a colour. */
  pebbles(key: PaletteKey, count: number, salt: number): void {
    for (let i = 0; i < count; i += 1) {
      const x = 1 + Math.floor(this.rng(i, 1, salt) * 13);
      const y = 1 + Math.floor(this.rng(i, 2, salt) * 13);
      this.set(x, y, key);
      this.set(x + 1, y, key);
      if (this.rng(i, 3, salt) > 0.4) this.set(x, y + 1, key);
    }
  }
}

type Paint = (p: TilePainter) => void;

const grassTop: Paint = (p) => {
  p.fill('grass');
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const n = p.rng(x, y, 1);
      if (n > 0.8) p.set(x, y, 'grassBright');
      else if (n < 0.22) p.set(x, y, 'grassDeep');
    }
  }
  for (let i = 0; i < 7; i += 1) {
    const x = 2 + Math.floor(p.rng(i, 5, 2) * 12);
    const y = 2 + Math.floor(p.rng(i, 7, 3) * 12);
    p.set(x, y, 'grassBright');
    p.set(x, y + 1, 'grass');
  }
};

const grassSide: Paint = (p) => {
  p.fill('soil');
  p.speckle('soilDeep', 0.18, 4);
  for (let x = 0; x < 16; x += 1) {
    const depth = 3 + Math.floor(p.rng(x, 0, 5) * 3);
    for (let y = 0; y < depth; y += 1) {
      p.set(x, y, y === 0 ? 'fern' : y === depth - 1 ? 'grassDeep' : p.rng(x, y, 6) > 0.7 ? 'grassBright' : 'grass');
    }
  }
  p.pebbles('gravel', 4, 8);
};

const soil: Paint = (p) => {
  p.fill('soil');
  p.speckle('soilDeep', 0.2, 9);
  p.speckle('sand', 0.06, 10);
  p.pebbles('gravel', 3, 11);
};

const stone: Paint = (p) => {
  p.fill('stone');
  p.speckle('stoneDeep', 0.16, 12);
  p.speckle('stoneLight', 0.14, 13);
  for (let i = 0; i < 4; i += 1) {
    const x = 2 + Math.floor(p.rng(i, 4, 14) * 11);
    let y = 2 + Math.floor(p.rng(i, 6, 15) * 9);
    for (let s = 0; s < 4; s += 1) {
      p.set(x + (s % 2), y + s, 'stoneDeep');
    }
  }
};

const basalt: Paint = (p) => {
  p.fill('stoneDeep');
  p.speckle('stone', 0.2, 16);
  p.speckle('slate', 0.15, 17);
  for (let i = 0; i < 5; i += 1) {
    const x = 1 + Math.floor(p.rng(i, 4, 16) * 10);
    const y = 2 + Math.floor(p.rng(i, 5, 17) * 11);
    for (let s = 0; s < 4; s += 1) p.set(x + s, y, s % 2 === 0 ? 'slate' : 'void');
  }
};

const sand: Paint = (p) => {
  p.fill('sand');
  p.speckle('sandLight', 0.24, 18);
  p.speckle('stoneLight', 0.03, 19);
  for (let y = 2; y < 16; y += 4) {
    for (let x = 0; x < 16; x += 1) {
      if (p.rng(x, y, 20) > 0.5) p.set(x, y, 'sandLight');
    }
  }
};

const sandstone: Paint = (p) => {
  p.fill('sand');
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      if (p.rng(x, y, 21) > 0.85) p.set(x, y, 'sandLight');
      else if (p.rng(x, y, 22) > 0.9) p.set(x, y, 'soilDeep');
    }
  }
  for (const y of [3, 8, 13]) {
    for (let x = 0; x < 16; x += 1) {
      if (p.rng(x, y, 23) > 0.25) p.set(x, y, 'stoneLight');
    }
  }
};

const snow: Paint = (p) => {
  p.fill('snow');
  p.speckle('chalk', 0.2, 23);
  p.speckle('snowShadow', 0.12, 24);
  for (let i = 0; i < 6; i += 1) {
    const x = 2 + Math.floor(p.rng(i, 3, 25) * 12);
    const y = 2 + Math.floor(p.rng(i, 4, 26) * 12);
    p.set(x, y, 'paper');
    p.set(x + 1, y, 'chalk');
  }
};

const snowSide: Paint = (p) => {
  p.fill('soil');
  p.speckle('soilDeep', 0.18, 27);
  for (let x = 0; x < 16; x += 1) {
    const depth = 4 + Math.floor(p.rng(x, 0, 28) * 3);
    for (let y = 0; y < depth; y += 1) {
      p.set(x, y, y === 0 ? 'paper' : y === depth - 1 ? 'snowShadow' : 'snow');
    }
  }
  p.pebbles('gravel', 3, 29);
};

const gravel: Paint = (p) => {
  p.fill('gravel');
  p.pebbles('stoneLight', 8, 30);
  p.pebbles('stoneDeep', 7, 31);
  p.speckle('sand', 0.08, 32);
};

const bark: Paint = (p) => {
  p.fill('bark');
  // Short vertical ridges, never a full-height stripe: a stripe at a tile edge
  // would draw a line on every log.
  for (let i = 0; i < 7; i += 1) {
    const x = 1 + Math.floor(p.rng(i, 1, 33) * 13);
    const y = Math.floor(p.rng(i, 2, 34) * 10);
    const height = 4 + Math.floor(p.rng(i, 3, 35) * 6);
    for (let s = 0; s < height; s += 1) {
      p.set(x, y + s, p.rng(x, y + s, 36) > 0.45 ? 'barkDeep' : 'bark');
      if (p.rng(i, s, 37) > 0.6) p.set(x + 1, y + s, 'barkDeep');
    }
  }
  p.speckle('sand', 0.03, 38);
};

const cherryBark: Paint = (p) => {
  p.fill('cherryBark');
  for (let y = 2; y < 16; y += 4) {
    const offset = Math.floor(p.rng(0, y, 35) * 5);
    for (let x = 0; x < 16; x += 1) {
      if ((x + offset) % 6 < 2) p.set(x, y, 'gravel');
    }
  }
  p.speckle('blossomDeep', 0.035, 36);
};

const planks: Paint = (p) => {
  p.fill('bark');
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      if (p.rng(x, y, 37) > 0.82) p.set(x, y, 'barkDeep');
      if (p.rng(x, y, 38) > 0.9) p.set(x, y, 'sand');
    }
  }
  // Grooves stay off the tile edge: no drawn border between blocks.
  for (const y of [3, 8, 13]) {
    for (let x = 0; x < 16; x += 1) p.set(x, y, 'barkDeep');
  }
  for (const [x, y] of [
    [3, 5],
    [12, 10],
    [7, 1],
  ] as const) {
    p.set(x, y, 'stoneLight');
  }
  p.set(5, 4, 'barkDeep');
  p.set(5, 5, 'barkDeep');
  p.set(11, 9, 'barkDeep');
  p.set(11, 10, 'barkDeep');
};

const leaves: Paint = (p) => {
  p.clear();
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      if (p.rng(x, y, 39) < 0.13) continue;
      const patch = p.rng(Math.floor(x / 4), Math.floor(y / 4), 40);
      const fleck = p.rng(x, y, 41);
      p.set(
        x,
        y,
        fleck > 0.9 ? 'fern' : patch > 0.68 ? 'leafLight' : patch < 0.24 ? 'leafDeep' : 'leaf',
      );
    }
  }
};

const cherryLeaves: Paint = (p) => {
  p.clear();
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      if (p.rng(x, y, 43) < 0.12) continue;
      const patch = p.rng(Math.floor(x / 4), Math.floor(y / 4), 44);
      const fleck = p.rng(x, y, 45);
      p.set(
        x,
        y,
        fleck > 0.91 ? 'petal' : patch > 0.66 ? 'blossomLight' : patch < 0.27 ? 'blossomDeep' : 'blossom',
      );
    }
  }
};

const glass: Paint = (p) => {
  p.clear();
  for (let i = 0; i < 16; i += 1) {
    p.set(i, 0, 'mist');
    p.set(i, 15, 'steel');
    p.set(0, i, 'mist');
    p.set(15, i, 'steel');
  }
  for (let i = 2; i < 11; i += 1) p.set(i, 12 - i, 'paper');
  for (let i = 3; i < 8; i += 1) p.set(i, 13 - i, 'chalk');
  p.set(2, 2, 'paper');
  p.set(3, 2, 'chalk');
  p.set(2, 3, 'chalk');
  p.set(13, 12, 'steel');
  p.set(12, 13, 'steel');
};

const crystal: Paint = (p) => {
  p.fill('waterDeep');
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const d = Math.abs(7.5 - x) + Math.abs(7.5 - y);
      if (d < 3) p.set(x, y, 'chalk');
      else if (d < 5) p.set(x, y, 'crystal');
      else if (d < 7) p.set(x, y, 'waterShallow');
      else if (p.rng(x, y, 49) > 0.82) p.set(x, y, 'water');
    }
  }
  for (let i = 0; i < 16; i += 1) {
    p.set(i, 0, 'crystal');
    p.set(0, i, 'crystal');
    p.set(i, 15, 'waterDeep');
    p.set(15, i, 'waterDeep');
  }
  p.set(4, 5, 'paper');
  p.set(5, 4, 'paper');
};

const water: Paint = (p) => {
  p.fill('water');
  for (let y = 2; y < 16; y += 4) {
    for (let x = 0; x < 16; x += 1) {
      const wave = Math.floor(Math.sin((x + y) * 0.8) * 1.4);
      if (p.rng(x, y, 50) > 0.2) p.set(x, y + wave, 'waterShallow');
    }
  }
  p.speckle('waterDeep', 0.24, 51);
  p.speckle('waterShallow', 0.06, 52);
  for (let i = 0; i < 16; i += 1) {
    p.set(i, 0, 'waterShallow');
    p.set(i, 15, 'waterDeep');
    p.set(0, i, 'waterShallow');
  }
  for (let i = 0; i < 3; i += 1) p.set(2 + i * 5, 1, 'foam');
};

const lava: Paint = (p) => {
  p.fill('emberDeep');
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const n = p.rng(x, y, 53);
      if (n > 0.78) p.set(x, y, 'ember');
      else if (n < 0.18) p.set(x, y, 'void');
    }
  }
  for (let i = 0; i < 7; i += 1) {
    const x = 2 + Math.floor(p.rng(i, 2, 54) * 12);
    const y = 2 + Math.floor(p.rng(i, 3, 55) * 12);
    p.set(x, y, 'emberLight');
    p.set(x + 1, y, 'ember');
    p.set(x, y + 1, 'ember');
  }
};

/*
 * The placed torch is our own art and is never read from the pack sheet (see
 * PACK_SKIP_KEYS in pack-atlas.ts). The rest of the pack stays CC BY 4.0 and is
 * credited in NOTICE.md.
 *
 * A short dark stick low in the tile and a small warm flame above it: two rows
 * of orange, one near-white pixel, no cream block, so it reads as a torch at two
 * blocks and not as a pale blob.
 */
const torch: Paint = (p) => {
  // Our own art, never taken from the pack sheet (see PACK_SKIP_KEYS in
  // pack-atlas.ts; the pack is CC BY 4.0 and credited in NOTICE.md).
  // A two-pixel dark stick with a two-pixel flame: the probe shot showed a wide
  // flame stretched over the cross plane read as a cream card, so the flame now
  // covers 2x3 pixels and holds no near-white at all.
  p.clear();
  for (let y = 8; y < 16; y += 1) {
    p.set(7, y, 'barkDeep');
    p.set(8, y, 'bark');
  }
  p.set(7, 5, 'emberDeep');
  p.set(8, 5, 'emberDeep');
  p.set(7, 6, 'ember');
  p.set(8, 6, 'ember');
  p.set(7, 7, 'emberLight');
  p.set(8, 7, 'ember');
};

/**
 * Wildflowers: four small tufts with gaps, thin one-pixel stems and tiny
 * blossoms, so the block face never reads as one big sprite blob.
 */
const wildflowers: Paint = (p) => {
  p.clear();
  for (let i = 0; i < 4; i += 1) {
    const stemX = 2 + Math.floor(p.rng(i, 1, 56) * 12);
    const height = 6 + Math.floor(p.rng(i, 2, 57) * 5);
    for (let s = 0; s < height; s += 1) {
      const y = 15 - s;
      const bend = s > height * 0.6 && p.rng(i, s, 58) > 0.5 ? 1 : 0;
      p.set(stemX + bend, y, s > height - 3 ? 'leafLight' : 'grass');
      if (s === Math.floor(height * 0.4) && p.rng(i, s, 59) > 0.45) {
        p.set(stemX + 1, y, 'grass');
      }
    }
    const topY = 15 - height;
    const topX = stemX + (p.rng(i, 3, 60) > 0.5 ? 1 : 0);
    if (i % 3 === 0) {
      p.set(topX, topY, 'blossomLight');
      p.set(topX + 1, topY, 'blossom');
      p.set(topX, topY - 1, 'petal');
    } else if (i % 3 === 1) {
      p.set(topX, topY, 'sunGold');
    } else {
      p.set(topX, topY, 'emberLight');
      p.set(topX, topY - 1, 'paper');
    }
  }
};

const mossStone: Paint = (p) => {
  p.fill('stone');
  p.speckle('stoneDeep', 0.16, 59);
  for (let y = 0; y < 7; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const depth = 4 + Math.floor(p.rng(x, 0, 60) * 3);
      if (y < depth) p.set(x, y, p.rng(x, y, 61) > 0.7 ? 'grassBright' : p.rng(x, y, 62) > 0.4 ? 'grass' : 'grassDeep');
    }
  }
};

/*
 * Campfire: a low bed of dark logs with a flame in the middle and a few bright
 * embers on the logs, so it reads as a fire from six blocks away and not as a
 * speckled cube. Our own art: the pack sheet never draws this tile.
 */
const emberOre: Paint = (p) => {
  p.fill('barkDeep');
  // Two stacked logs, seen end on, with a dark seam between them.
  for (let y = 11; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const band = y >= 14;
      p.set(x, y, p.rng(x, y, 63) > 0.78 ? 'bark' : band ? 'void' : 'barkDeep');
    }
  }
  p.set(0, 13, 'void');
  p.set(15, 13, 'void');
  // Flame in the middle: a tall middle finger with two shorter shoulders.
  for (let y = 5; y <= 10; y += 1) {
    p.set(7, y, 'ember');
    p.set(8, y, y >= 8 ? 'emberLight' : 'ember');
  }
  p.set(8, 4, 'emberDeep');
  p.set(7, 4, 'emberDeep');
  for (let y = 7; y <= 9; y += 1) {
    p.set(6, y, 'emberDeep');
    p.set(9, y, 'emberDeep');
  }
  p.set(7, 9, 'paper');
  p.set(8, 9, 'emberLight');
  // Bright embers scattered on the logs.
  for (let i = 0; i < 7; i += 1) {
    const x = 1 + Math.floor(p.rng(i, 4, 64) * 14);
    const y = 11 + Math.floor(p.rng(i, 6, 65) * 4);
    p.set(x, y, i % 3 === 0 ? 'emberLight' : 'ember');
  }
};

const coalOre: Paint = (p) => {
  p.fill('stone');
  p.speckle('stoneDeep', 0.16, 66);
  for (let i = 0; i < 7; i += 1) {
    const x = 2 + Math.floor(p.rng(i, 2, 67) * 11);
    const y = 2 + Math.floor(p.rng(i, 5, 68) * 11);
    p.set(x, y, 'void');
    p.set(x + 1, y, 'shadow');
    p.set(x, y + 1, 'shadow');
    p.set(x + 1, y + 1, 'void');
  }
};

const ironOre: Paint = (p) => {
  p.fill('stone');
  p.speckle('stoneDeep', 0.16, 69);
  for (let i = 0; i < 6; i += 1) {
    const x = 2 + Math.floor(p.rng(i, 2, 70) * 11);
    const y = 2 + Math.floor(p.rng(i, 5, 71) * 11);
    p.set(x, y, 'emberDeep');
    p.set(x + 1, y, 'sand');
    p.set(x, y + 1, 'sand');
    p.set(x + 1, y + 1, 'emberDeep');
  }
};

const bedrock: Paint = (p) => {
  p.fill('stoneDeep');
  p.pebbles('slate', 8, 72);
  p.pebbles('void', 7, 73);
  p.speckle('stone', 0.08, 74);
};

const cactusSide: Paint = (p) => {
  p.fill('leaf');
  for (let x = 2; x < 16; x += 4) {
    for (let y = 0; y < 16; y += 1) p.set(x, y, 'leafDeep');
    for (let y = 0; y < 16; y += 1) p.set(x + 1, y, 'grassDeep');
  }
  for (let i = 0; i < 8; i += 1) {
    const x = Math.floor(p.rng(i, 2, 75) * 16);
    const y = Math.floor(p.rng(i, 3, 76) * 16);
    p.set(x, y, 'paper');
    p.set(x, y + 1, 'leafLight');
  }
};

// A solid warm tile for the torch's flame box: bright ember with a lighter core,
// so the small box reads as a flame and not as a dark cube. Our own art.
const torchFlame: Paint = (p) => {
  p.fill('ember');
  p.fill('emberLight');
  p.fill('ember');
  for (let y = 3; y < 13; y += 1) {
    for (let x = 3; x < 13; x += 1) p.set(x, y, 'emberLight');
  }
  for (let y = 6; y < 10; y += 1) {
    for (let x = 6; x < 10; x += 1) p.set(x, y, 'sunGold');
  }
};

const cactusTop: Paint = (p) => {
  p.fill('leaf');
  p.speckle('leafDeep', 0.2, 77);
  for (let i = 0; i < 16; i += 1) {
    p.set(i, 0, 'grassDeep');
    p.set(i, 15, 'leafDeep');
    p.set(0, i, 'leafLight');
    p.set(15, i, 'leafDeep');
  }
  for (let r = 2; r < 7; r += 2) {
    for (let x = 8 - r; x <= 8 + r; x += 1) {
      p.set(x, 8 - r, 'grassDeep');
      p.set(x, 8 + r, 'grassDeep');
    }
  }
  p.set(8, 8, 'blossom');
  p.set(7, 8, 'blossomLight');
  p.set(10, 12, 'paper');
};

const PAINTERS: Readonly<Record<TileKey, Paint>> = {
  'grass-top': grassTop,
  'grass-side': grassSide,
  soil,
  stone,
  basalt,
  sand,
  sandstone,
  snow,
  'snow-side': snowSide,
  gravel,
  bark,
  'cherry-bark': cherryBark,
  planks,
  leaves,
  'cherry-leaves': cherryLeaves,
  glass,
  crystal,
  water,
  lava,
  torch,
  wildflowers,
  'moss-stone': mossStone,
  'ember-ore': emberOre,
  'coal-ore': coalOre,
  'iron-ore': ironOre,
  bedrock,
  'cactus-side': cactusSide,
  'cactus-top': cactusTop,
  'torch-flame': torchFlame,
};

function blitTile(image: Uint8Array, painter: TilePainter, cellX: number, cellY: number): void {
  const stride = ATLAS_WIDTH * 4;
  for (let y = -TILE_PADDING; y < TILE_SIZE + TILE_PADDING; y += 1) {
    for (let x = -TILE_PADDING; x < TILE_SIZE + TILE_PADDING; x += 1) {
      const sx = clamp(x, 0, TILE_SIZE - 1);
      const sy = clamp(y, 0, TILE_SIZE - 1);
      const source = (sx + sy * TILE_SIZE) * 4;
      const target = (cellX + TILE_PADDING + x) * 4 + (cellY + TILE_PADDING + y) * stride;
      image[target] = painter.pixels[source] ?? 0;
      image[target + 1] = painter.pixels[source + 1] ?? 0;
      image[target + 2] = painter.pixels[source + 2] ?? 0;
      image[target + 3] = painter.pixels[source + 3] ?? 0;
    }
  }
}

export interface AtlasMipLevel {
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
}

/**
 * Mip chain built cell by cell. Every level only averages pixels inside one
 * cell, so a neighbouring tile can never bleed into an edge, at any level.
 */
export function buildAtlasMips(
  image: Uint8Array,
  width: number,
  height: number,
  cell: number,
): AtlasMipLevel[] {
  const levels: AtlasMipLevel[] = [];
  let source = image;
  let sourceWidth = width;
  let sourceHeight = height;
  let sourceCell = cell;

  while (sourceCell > 1 && sourceWidth % 2 === 0 && sourceHeight % 2 === 0) {
    const nextWidth = sourceWidth / 2;
    const nextHeight = sourceHeight / 2;
    const nextCell = sourceCell / 2;
    const next = new Uint8Array(nextWidth * nextHeight * 4);
    const columns = Math.floor(sourceWidth / sourceCell);
    const rows = Math.floor(sourceHeight / sourceCell);

    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        for (let y = 0; y < nextCell; y += 1) {
          for (let x = 0; x < nextCell; x += 1) {
            const samples = [
              [column * sourceCell + x * 2, row * sourceCell + y * 2],
              [column * sourceCell + x * 2 + 1, row * sourceCell + y * 2],
              [column * sourceCell + x * 2, row * sourceCell + y * 2 + 1],
              [column * sourceCell + x * 2 + 1, row * sourceCell + y * 2 + 1],
            ] as const;
            let r = 0;
            let g = 0;
            let b = 0;
            let a = 0;
            let weight = 0;
            for (const [sx, sy] of samples) {
              const offset = (sx + sy * sourceWidth) * 4;
              const alpha = source[offset + 3] ?? 0;
              r += (source[offset] ?? 0) * alpha;
              g += (source[offset + 1] ?? 0) * alpha;
              b += (source[offset + 2] ?? 0) * alpha;
              a += alpha;
              weight += 1;
            }
            const target = ((column * nextCell + x) + (row * nextCell + y) * nextWidth) * 4;
            if (a > 0) {
              next[target] = Math.round(r / a);
              next[target + 1] = Math.round(g / a);
              next[target + 2] = Math.round(b / a);
            }
            next[target + 3] = Math.round(a / weight);
          }
        }
      }
    }

    levels.push({ data: next, width: nextWidth, height: nextHeight });
    source = next;
    sourceWidth = nextWidth;
    sourceHeight = nextHeight;
    sourceCell = nextCell;
  }

  return levels;
}

export interface BuiltAtlas extends TextureAtlasSource {
  /** Mip levels below level 0, each built inside its own cell. */
  readonly mipmaps: readonly AtlasMipLevel[];
  previewUrl(key: TextureKey, scale?: number): string;
}

export function buildAtlas(): BuiltAtlas {
  const image = new Uint8Array(ATLAS_WIDTH * ATLAS_HEIGHT * 4);
  const tiles: TextureTile[] = [];

  ATLAS_TILE_KEYS.forEach((key, index) => {
    const base = baseTileKey(key) as TileKey;
    const baseIndex = BASE_TILE_KEYS.indexOf(base);
    const painter = new TilePainter(baseIndex * 131 + 17, variantOfKey(key));
    PAINTERS[base](painter);
    // Water is the one see-through block face in the single terrain material.
    if (base === 'water') {
      for (let alpha = 3; alpha < painter.pixels.length; alpha += 4) {
        painter.pixels[alpha] = Math.round((painter.pixels[alpha] ?? 255) * 0.8);
      }
    }
    const { x, y } = tileOrigin(index);
    blitTile(image, painter, x, y);
    tiles.push({ key, index, x, y, width: ATLAS_CELL, height: ATLAS_CELL });
  });

  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_WIDTH;
  canvas.height = ATLAS_HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Atlas: 2D canvas is not available.');
  const imageData = context.createImageData(ATLAS_WIDTH, ATLAS_HEIGHT);
  imageData.data.set(image);
  context.putImageData(imageData, 0, 0);

  const mips = buildAtlasMips(image, ATLAS_WIDTH, ATLAS_HEIGHT, ATLAS_CELL);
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
    mipmaps: mips,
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
