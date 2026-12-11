/**
 * Camera and world probes for the debug hook: read the live state, move the
 * camera by the same fields a mouse move writes, and inspect blocks.
 */

import { REACH } from '../player/interaction';
import { raycastVoxel } from '../player/raycast';
import type { AppView, DebugApi, FrameStats, TargetReport } from './debug-api';

type CoreProbes = Pick<
  DebugApi,
  | 'ready'
  | 'mode'
  | 'seed'
  | 'spawn'
  | 'info'
  | 'perf'
  | 'locked'
  | 'teleport'
  | 'fall'
  | 'look'
  | 'aimAt'
  | 'target'
  | 'blockAt'
  | 'press'
  | 'select'
  | 'surface'
>;

export function createCoreProbes(view: AppView, perf: () => FrameStats): CoreProbes {
  const targetable = (id: number): boolean => {
    if (id === 0) return false;
    const definition = view.registry.get(id);
    return Boolean(definition && !definition.liquid);
  };

  return {
    ready: () => view.sceneReady,
    mode: () => view.state.mode,
    seed: () => view.seed,
    spawn: () => ({ ...view.spawnPoint }),
    info: () => ({
      x: view.player?.position.x ?? 0,
      y: view.player?.position.y ?? 0,
      z: view.player?.position.z ?? 0,
      yaw: view.player?.yaw ?? 0,
      pitch: view.player?.pitch ?? 0,
      biome: view.currentBiome,
      chunks: view.manager?.stats.rendered ?? 0,
      loaded: view.manager?.stats.loaded ?? 0,
    }),
    perf,
    locked: () => view.locked,
    teleport: (x, y, z) => {
      const player = view.player;
      if (!player) return false;
      player.flying = true;
      player.position.x = x;
      player.position.y = y;
      player.position.z = z;
      player.velocity.x = 0;
      player.velocity.y = 0;
      player.velocity.z = 0;
      view.lastPosition = { x, y, z };
      return true;
    },
    fall: () => {
      const player = view.player;
      if (!player) return false;
      player.flying = false;
      player.velocity.y = 0;
      return true;
    },
    look: (yaw, pitch) => {
      const player = view.player;
      if (!player) return false;
      player.yaw = yaw;
      player.pitch = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, pitch));
      return true;
    },
    aimAt: (x, y, z) => {
      const player = view.player;
      if (!player) return null;
      const eye = player.eyePosition();
      const dx = x + 0.5 - eye.x;
      const dy = y + 0.5 - eye.y;
      const dz = z + 0.5 - eye.z;
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(dy, Math.hypot(dx, dz));
      player.yaw = yaw;
      player.pitch = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, pitch));
      return { yaw: player.yaw, pitch: player.pitch };
    },
    target: (): TargetReport | null => {
      const player = view.player;
      const manager = view.manager;
      if (!player || !manager) return null;
      const eye = player.eyePosition();
      const direction = player.lookDirection();
      const freshHit = raycastVoxel(
        eye,
        direction,
        REACH,
        (x, y, z) => manager.getBlock(x, y, z),
        targetable,
      );
      const storedHit = view.interaction?.currentTarget ?? null;
      const fresh = freshHit
        ? { block: freshHit.block, distance: freshHit.distance, adjacent: freshHit.adjacent }
        : null;
      const stored = storedHit
        ? { block: storedHit.block, distance: storedHit.distance, adjacent: storedHit.adjacent }
        : null;
      return {
        eye,
        direction,
        yaw: player.yaw,
        pitch: player.pitch,
        reach: REACH,
        fresh,
        stored,
        inside: Boolean(stored && stored.distance <= REACH),
      };
    },
    blockAt: (x, y, z) => {
      const manager = view.manager;
      if (!manager) return null;
      const definition = view.registry.get(manager.getBlock(x, y, z));
      return definition?.name ?? null;
    },
    press: (code, down) => {
      if (down) view.keys.add(code);
      else view.keys.delete(code);
      return view.keys.has(code);
    },
    select: (slot) => {
      if (slot < 0 || slot > 8) return false;
      view.selectSlot(slot);
      return true;
    },
    surface: (x, z) => view.manager?.surfaceY(Math.floor(x), Math.floor(z)) ?? 0,
  };
}
