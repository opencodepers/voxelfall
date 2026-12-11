/**
 * Isometric cube icon for a block item: the pack's own top and side tiles on
 * three shaded faces. Drawn at 48 px and shown at 32-36 px.
 */

import type { BuiltAtlas } from '../art/atlas';
import { TILE_PADDING, TILE_SIZE } from '../art/atlas-layout';
import type { BlockFaceTextures } from '../contracts';

const ICON = 48;

interface Face {
  key: keyof BlockFaceTextures;
  /** Parallelogram origin, then its two edge vectors. */
  x: number;
  y: number;
  ux: number;
  uy: number;
  vx: number;
  vy: number;
  /** Black overlay alpha, so the three faces read apart. */
  shade: number;
}

// Top diamond, front-left face and front-right face.
const FACES: readonly Face[] = [
  { key: 'up', x: 4, y: 12, ux: 20, uy: -10, vx: 20, vy: 10, shade: 0 },
  { key: 'south', x: 4, y: 12, ux: 20, uy: 10, vx: 0, vy: 22, shade: 0.16 },
  { key: 'east', x: 24, y: 22, ux: 20, uy: -10, vx: 0, vy: 22, shade: 0.3 },
];

function facePath(context: CanvasRenderingContext2D, face: Face): void {
  context.beginPath();
  context.moveTo(face.x, face.y);
  context.lineTo(face.x + face.ux, face.y + face.uy);
  context.lineTo(face.x + face.ux + face.vx, face.y + face.uy + face.vy);
  context.lineTo(face.x + face.vx, face.y + face.vy);
  context.closePath();
}

/** Build one cube icon as a PNG data URL. */
export function buildCubeIcon(atlas: BuiltAtlas, textures: BlockFaceTextures): string {
  const canvas = document.createElement('canvas');
  canvas.width = ICON;
  canvas.height = ICON;
  const context = canvas.getContext('2d');
  if (!context) return '';
  context.imageSmoothingEnabled = false;

  for (const face of FACES) {
    const tile = atlas.tiles.find((entry) => entry.key === textures[face.key]);
    if (!tile) continue;
    context.save();
    // Map the unit square onto the face parallelogram, then draw the tile.
    context.setTransform(face.ux, face.uy, face.vx, face.vy, face.x, face.y);
    context.drawImage(
      atlas.canvas,
      tile.x + TILE_PADDING,
      tile.y + TILE_PADDING,
      TILE_SIZE,
      TILE_SIZE,
      0,
      0,
      1,
      1,
    );
    context.restore();
    if (face.shade > 0) {
      facePath(context, face);
      context.fillStyle = `rgba(8, 10, 16, ${face.shade})`;
      context.fill();
    }
  }

  // A thin dark edge around the silhouette keeps the cube sharp on any tile.
  context.strokeStyle = 'rgba(8, 10, 16, 0.55)';
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(24, 1.5);
  context.lineTo(44.5, 12);
  context.lineTo(44.5, 34);
  context.lineTo(24, 44.5);
  context.lineTo(3.5, 34);
  context.lineTo(3.5, 12);
  context.closePath();
  context.stroke();

  return canvas.toDataURL('image/png');
}
