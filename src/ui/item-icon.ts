/**
 * Item icons: an isometric cube built from the pack for blocks, and the small
 * pixel drawings for tools and resources.
 */

import type { BlockRegistry, ItemId } from '../contracts';
import type { BuiltAtlas } from '../art/atlas';
import { PALETTE } from '../art/palette';
import { blockForItem, getItem } from '../game/items';
import { buildCubeIcon } from './cube-icon';

const ICON_SIZE = 32;

function drawTool(context: CanvasRenderingContext2D, kind: string, head: string): void {
  // A thick handle first, so the head sits on top of it and reads at 32 px.
  context.fillStyle = PALETTE.barkDeep;
  for (let step = 0; step <= 10; step += 1) {
    context.fillRect(6 + step * 1.7, 28 - step * 1.7, 4, 4);
  }
  context.fillStyle = head;
  if (kind === 'pick') {
    // A wide head with two prongs, so it reads as a pick and not a bar.
    context.fillRect(5, 3, 22, 4);
    context.fillRect(3, 5, 4, 8);
    context.fillRect(25, 5, 4, 8);
    context.fillStyle = PALETTE.barkDeep;
    context.fillRect(13, 6, 6, 3);
  } else if (kind === 'axe') {
    // Blade on one side of the handle, with a notch behind the edge.
    context.fillRect(17, 2, 11, 10);
    context.fillRect(14, 4, 6, 6);
    context.fillStyle = PALETTE.barkDeep;
    context.fillRect(22, 10, 5, 3);
    context.fillRect(18, 11, 3, 2);
  } else if (kind === 'shovel') {
    context.fillRect(16, 2, 10, 12);
    context.fillRect(19, 13, 4, 4);
    context.fillStyle = PALETTE.barkDeep;
    context.fillRect(17, 3, 3, 9);
  } else if (kind === 'blade') {
    // A tapered blade, a crossguard and a short hilt.
    context.fillRect(19, 1, 3, 4);
    context.fillRect(18, 5, 4, 10);
    context.fillRect(17, 15, 6, 2);
    context.fillRect(14, 17, 12, 3);
    context.fillStyle = PALETTE.barkDeep;
    context.fillRect(18, 20, 4, 3);
    context.fillRect(16, 23, 8, 2);
  } else {
    context.fillRect(14, 3, 12, 10);
  }
}

function drawResource(context: CanvasRenderingContext2D, itemId: ItemId): void {
  const set = (key: keyof typeof PALETTE): string => PALETTE[key];
  if (itemId === 'stick') {
    context.fillStyle = set('bark');
    for (let step = 0; step < 9; step += 1) context.fillRect(8 + step * 2, 24 - step * 2, 3, 3);
    return;
  }
  if (itemId === 'coal') {
    context.fillStyle = set('void');
    context.fillRect(9, 10, 14, 12);
    context.fillStyle = set('shadow');
    context.fillRect(12, 8, 8, 4);
    return;
  }
  if (itemId === 'iron') {
    context.fillStyle = set('mist');
    context.fillRect(8, 12, 16, 8);
    context.fillStyle = set('steel');
    context.fillRect(10, 20, 12, 3);
    return;
  }
  if (itemId === 'ember') {
    context.fillStyle = set('ember');
    context.beginPath();
    context.moveTo(16, 5);
    context.lineTo(25, 16);
    context.lineTo(16, 27);
    context.lineTo(7, 16);
    context.closePath();
    context.fill();
    context.fillStyle = set('emberLight');
    context.fillRect(14, 12, 4, 4);
    return;
  }
  if (itemId === 'stone_brick') {
    context.fillStyle = set('stone');
    context.fillRect(5, 7, 22, 18);
    context.fillStyle = set('stoneDeep');
    for (let y = 7; y < 25; y += 6) context.fillRect(5, y, 22, 2);
    for (let y = 7; y < 25; y += 6) {
      for (let x = 5 + ((y / 6) % 2) * 6; x < 27; x += 12) context.fillRect(x, y, 2, 6);
    }
    return;
  }
  if (itemId === 'fence') {
    context.fillStyle = set('bark');
    context.fillRect(7, 6, 3, 20);
    context.fillRect(22, 6, 3, 20);
    context.fillRect(7, 10, 18, 3);
    context.fillRect(7, 19, 18, 3);
    return;
  }
  context.fillStyle = set('steel');
  context.fillRect(7, 7, 18, 18);
  context.fillStyle = set('chalk');
  context.font = 'bold 12px sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(itemId.slice(0, 1).toUpperCase(), 16, 16);
}

/** One cached icon factory per screen, keyed by item id. */
export function createIconFactory(
  atlas: BuiltAtlas,
  registry: BlockRegistry,
): (itemId: ItemId) => string {
  const cache = new Map<ItemId, string>();
  const cubes = new Map<string, string>();
  return (itemId: ItemId): string => {
    const cached = cache.get(itemId);
    if (cached) return cached;

    const blockId = blockForItem(itemId);
    if (blockId !== undefined) {
      const definition = registry.get(blockId);
      if (definition) {
        // The three textures remember the look, so one cube per block look.
        const key = `${definition.textures.up}|${definition.textures.south}|${definition.textures.east}`;
        let cube = cubes.get(key);
        if (!cube) {
          cube = buildCubeIcon(atlas, definition.textures);
          cubes.set(key, cube);
        }
        cache.set(itemId, cube);
        return cube;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = ICON_SIZE;
    canvas.height = ICON_SIZE;
    const context = canvas.getContext('2d');
    if (!context) return '';
    context.imageSmoothingEnabled = false;
    const item = getItem(itemId);
    if (item?.tool) {
      const head =
        itemId.startsWith('stone_')
          ? PALETTE.stoneLight
          : itemId.startsWith('iron_')
            ? PALETTE.mist
            : PALETTE.sand;
      drawTool(context, item.tool.kind, head);
    } else {
      drawResource(context, itemId);
    }
    const url = canvas.toDataURL('image/png');
    cache.set(itemId, url);
    return url;
  };
}
