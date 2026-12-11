/**
 * The message board text: three short lines drawn into a canvas and hung on a
 * plane in front of the board blocks. The font is the game's display font, and
 * the plane is 2 blocks wide, so the lines read from about 3 blocks away.
 *
 * The renderer keeps its scene private, so this reads it through a small
 * structural view and adds one mesh, once.
 */

import * as THREE from 'three';
import { BOARD_LINES } from '../game/village-trade';

export const BOARD_WIDTH = 2;
export const BOARD_HEIGHT = 0.9;
/** Canvas pixels per block, so the text stays crisp at 3 blocks. */
const PIXELS_PER_BLOCK = 320;

function drawBoard(lines: readonly string[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = BOARD_WIDTH * PIXELS_PER_BLOCK;
  canvas.height = BOARD_HEIGHT * PIXELS_PER_BLOCK;
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  context.fillStyle = '#2b2118';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#6b4f33';
  context.lineWidth = 10;
  context.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);
  const lineHeight = canvas.height / lines.length;
  lines.forEach((line, index) => {
    const size = index === 0 ? 96 : 74;
    context.font = `${index === 0 ? 'bold ' : ''}${size}px "Trebuchet MS", "Segoe UI", sans-serif`;
    context.fillStyle = index === 0 ? '#f3d9a4' : '#e8dcc4';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(line, canvas.width / 2, lineHeight * (index + 0.5), canvas.width - 40);
  });
  return canvas;
}

/** One plane with the three board lines, ready to place in the world. */
export function createBoardLabel(lines: readonly string[] = BOARD_LINES): THREE.Mesh {
  const texture = new THREE.CanvasTexture(drawBoard(lines));
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(BOARD_WIDTH, BOARD_HEIGHT),
    new THREE.MeshBasicMaterial({ map: texture, transparent: false }),
  );
  mesh.name = 'village-board-label';
  return mesh;
}

interface SceneView {
  scene?: THREE.Scene;
}

/**
 * Hang the label on the board and keep the mesh, so a later world can remove
 * it. Returns the mesh, or null when the renderer has no scene yet.
 */
export function attachBoardLabel(
  renderer: unknown,
  centre: { x: number; y: number; z: number },
  lookAt: { x: number; y: number; z: number },
): THREE.Mesh | null {
  const scene = (renderer as SceneView).scene;
  if (!scene) return null;
  const mesh = createBoardLabel();
  mesh.position.set(centre.x, centre.y, centre.z);
  mesh.lookAt(new THREE.Vector3(lookAt.x, lookAt.y, lookAt.z));
  scene.add(mesh);
  return mesh;
}

export function removeBoardLabel(renderer: unknown, mesh: THREE.Mesh | null): void {
  if (!mesh) return;
  const scene = (renderer as SceneView).scene;
  scene?.remove(mesh);
  mesh.geometry.dispose();
  const material = mesh.material;
  if (material instanceof THREE.MeshBasicMaterial) {
    material.map?.dispose();
    material.dispose();
  }
}
