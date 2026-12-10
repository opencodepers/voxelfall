/**
 * Test-only camera and world probes, mounted only when the URL has ?debug=1.
 *
 * tools/capture uses it to drive the game without a mouse: teleport, look,
 * set the clock, wait for chunks, and find blocks for close-ups. Normal play
 * never loads it, and it changes nothing until a probe is called.
 *
 * The app shell keeps its state private, so this module reads it through the
 * structural view below. Only test code should reach into the instance.
 */

import {
  CHUNK_HEIGHT,
  type BlockRegistry,
  type GameMode,
  type GameState,
  type QualityPreset,
  type Vec3,
} from '../contracts';
import type { Player } from '../player/player';
import type { VoxelRenderer } from '../render/voxel-renderer';
import type { ChunkManager } from '../world/chunk-manager';
import type { Biome, SpawnPoint } from '../world/worldgen';
import type { VoxelApp } from './voxel-app';

/** Shape of the probe object that tools/capture drives. */
export interface DebugApi {
  ready(): boolean;
  mode(): GameMode;
  seed(): number;
  spawn(): SpawnPoint;
  info(): {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    biome: string;
    chunks: number;
  };
  teleport(x: number, y: number, z: number): boolean;
  look(yaw: number, pitch: number): boolean;
  setTime(hours: number): number;
  preset(name: string): string;
  surface(x: number, z: number): number;
  settle(x: number, z: number, radius?: number): Promise<boolean>;
  findBlocks(
    names: string[],
    centreX: number,
    centreZ: number,
    radius: number,
  ): Array<{ name: string; x: number; y: number; z: number }>;
}

/** The parts of the app shell these probes touch. */
interface AppView {
  sceneReady: boolean;
  state: GameState;
  seed: number;
  spawnPoint: SpawnPoint;
  player: Player | null;
  manager: ChunkManager | null;
  renderer: VoxelRenderer;
  registry: BlockRegistry;
  currentBiome: Biome;
  timeOfDay: number;
  lastPosition: Vec3;
}

export function installDebugHook(app: VoxelApp): void {
  const view = app as unknown as AppView;

  const api: DebugApi = {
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
    }),
    teleport: (x: number, y: number, z: number) => {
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
    look: (yaw: number, pitch: number) => {
      const player = view.player;
      if (!player) return false;
      player.yaw = yaw;
      player.pitch = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, pitch));
      return true;
    },
    setTime: (hours: number) => {
      view.timeOfDay = (((hours / 24) % 1) + 1) % 1;
      view.state.timeOfDay = view.timeOfDay;
      return view.timeOfDay;
    },
    preset: (name: string) => {
      view.renderer.setQualityPreset(name as QualityPreset);
      return name;
    },
    surface: (x: number, z: number) => view.manager?.surfaceY(Math.floor(x), Math.floor(z)) ?? 0,
    settle: async (x: number, z: number, radius = 2) => {
      const manager = view.manager;
      if (!manager) return false;
      await manager.ensureReady(x, z, radius, () => undefined);
      manager.update(x, z);
      return true;
    },
    findBlocks: (names: string[], centreX: number, centreZ: number, radius: number) => {
      const manager = view.manager;
      if (!manager) return [];
      const wanted = new Map<number, string>();
      for (let id = 1; id < 64; id += 1) {
        const definition = view.registry.get(id);
        if (definition && names.includes(definition.name)) wanted.set(id, definition.name);
      }
      const hits: Array<{ name: string; x: number; y: number; z: number }> = [];
      const cx = Math.floor(centreX);
      const cz = Math.floor(centreZ);
      for (let dz = -radius; dz <= radius; dz += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          const x = cx + dx;
          const z = cz + dz;
          const surface = manager.surfaceY(x, z);
          const top = Math.min(CHUNK_HEIGHT - 1, surface + 24);
          for (let y = Math.max(1, surface - 2); y <= top; y += 1) {
            const name = wanted.get(manager.getBlock(x, y, z));
            if (name) hits.push({ name, x, y, z });
          }
        }
      }
      return hits;
    },
  };

  (window as unknown as { __vf?: DebugApi }).__vf = api;
}
