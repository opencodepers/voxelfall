/**
 * Test-only camera and world probes, mounted only when the URL has ?debug=1.
 *
 * tools/capture and tools/playthrough use it to drive the game without a
 * mouse: teleport, aim, mine, place, craft and save. Normal play never loads
 * it, and it changes nothing until a probe is called.
 *
 * The probe groups live beside this file; this module joins them.
 */

import * as THREE from 'three';
import { BOARD_HEIGHT, BOARD_WIDTH } from '../render/board-label';
import { createCoreProbes } from './debug-probes';
import { createPlayProbes } from './debug-play';
import { installFrameCounter } from './debug-perf';
import type { AppView, DebugApi } from './debug-api';
import type { VoxelApp } from './voxel-app';

export function installDebugHook(app: VoxelApp): void {
  const view = app as unknown as AppView;
  const perf = installFrameCounter(() => view.manager?.stats.rendered ?? 0);
  const api: DebugApi = {
    ...createCoreProbes(view, perf),
    ...createPlayProbes(view),
    boardLabel: () => boardLabelProbe(view),
  };
  (window as unknown as { __vf?: DebugApi }).__vf = api;
  // A small world group, so a test can ask for a built chunk by name.
  // The ring the loader is building, so a check can read it without guessing.
  (window as unknown as { __vfRing?: unknown }).__vfRing = () =>
    view.manager ? view.manager.ringState() : null;
  (window as unknown as { __vfWorld?: unknown }).__vfWorld = {
    waitBuilt: (x: number, z: number, timeoutMs?: number) => api.waitBuilt(x, z, timeoutMs),
    blockAt: (x: number, y: number, z: number) => api.blockAt(x, y, z),
  };
}

export type { DebugApi, FrameStats, TargetReport } from './debug-api';

interface SceneAndCamera {
  scene?: THREE.Scene;
  camera?: THREE.Camera;
}

/**
 * Read the label mesh out of the scene and project its corners, so a capture can
 * aim at the label's own anchor and refuse a frame where the text runs off.
 */
function boardLabelProbe(view: AppView): ReturnType<DebugApi['boardLabel']> {
  const renderer = view.renderer as unknown as SceneAndCamera;
  const camera = renderer.camera;
  const mesh = renderer.scene?.getObjectByName('village-board-label');
  if (!camera || !mesh) return null;
  mesh.updateWorldMatrix(true, false);
  const anchor = mesh.getWorldPosition(new THREE.Vector3());
  const quaternion = mesh.getWorldQuaternion(new THREE.Quaternion());
  const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion).normalize();
  const corners: Array<{ x: number; y: number }> = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const point = new THREE.Vector3((sx * BOARD_WIDTH) / 2, (sy * BOARD_HEIGHT) / 2, 0)
        .applyMatrix4(mesh.matrixWorld)
        .project(camera);
      corners.push({ x: (point.x + 1) / 2, y: (1 - point.y) / 2 });
    }
  }
  const inside = corners.every(
    (corner) => corner.x >= 1 / 3 && corner.x <= 2 / 3 && corner.y >= 1 / 3 && corner.y <= 2 / 3,
  );
  return {
    anchor: { x: anchor.x, y: anchor.y, z: anchor.z },
    normal: { x: normal.x, y: normal.y, z: normal.z },
    corners,
    inside,
  };
}
