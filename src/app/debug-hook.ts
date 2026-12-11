/**
 * Test-only camera and world probes, mounted only when the URL has ?debug=1.
 *
 * tools/capture and tools/playthrough use it to drive the game without a
 * mouse: teleport, aim, mine, place, craft and save. Normal play never loads
 * it, and it changes nothing until a probe is called.
 *
 * The probe groups live beside this file; this module joins them.
 */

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
  };
  (window as unknown as { __vf?: DebugApi }).__vf = api;
  // A small world group, so a test can ask for a built chunk by name.
  (window as unknown as { __vfWorld?: unknown }).__vfWorld = {
    waitBuilt: (x: number, z: number, timeoutMs?: number) => api.waitBuilt(x, z, timeoutMs),
    blockAt: (x: number, y: number, z: number) => api.blockAt(x, y, z),
  };
}

export type { DebugApi, FrameStats, TargetReport } from './debug-api';
