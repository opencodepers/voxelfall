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
  Events,
  type BlockRegistry,
  type EventBus,
  type GameMode,
  type GameState,
  type ItemId,
  type QualityPreset,
  type Vec3,
} from '../contracts';
import { makeStack, type InventoryModel } from '../game/items';
import type { Player } from '../player/player';
import type { VoxelRenderer } from '../render/voxel-renderer';
import type { InventoryView } from '../ui/inventory-view';
import type { GridSize } from '../game/crafting-grid';
import type { ChunkManager } from '../world/chunk-manager';
import type { Biome, SpawnPoint } from '../world/worldgen';
import type { VoxelApp } from './voxel-app';

/** One frame of renderer counters, read from the patched GL entry points. */
export interface FrameStats {
  /** Chunk meshes with a live handle. */
  chunks: number;
  /** gl draw calls issued for the last rendered frame. */
  drawCalls: number;
  /** Triangles submitted for the last rendered frame. */
  triangles: number;
  /** Main-thread milliseconds between the last two frames. */
  frameMs: number;
  /** Frames per second from the same measurement. */
  fps: number;
}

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
    /** Chunk columns with a built mesh, nearest first. */
    chunks: number;
    /** Chunk columns generated and meshed around the player. */
    loaded: number;
  };
  perf(): FrameStats;
  teleport(x: number, y: number, z: number): boolean;
  fall(): boolean;
  breakBurst(name: string, x: number, y: number, z: number): boolean;
  setInventory(stacks: Array<{ itemId: string; count: number } | null>): boolean;
  openInventory(open: boolean, size?: GridSize): boolean;
  setCrafting(items: Array<{ itemId: string; count: number } | null>): boolean;
  inventorySummary(): { slots: number; filled: number; kinds: number };
  inventorySlots(): Array<string | null>;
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
  inventoryModel: InventoryModel;
  inventoryOpen: boolean;
  inventory: InventoryView | null;
  syncHotbar(): void;
  toggleInventory(): void;
  openInventory(size: GridSize): void;
  closeInventory(): void;
  events: EventBus;
  currentBiome: Biome;
  timeOfDay: number;
  lastPosition: Vec3;
}

export function installDebugHook(app: VoxelApp): void {
  const view = app as unknown as AppView;

  let lastFrameAt = performance.now();
  let frameMs = 16.7;
  let drawCalls = 0;
  let triangles = 0;
  let lastCalls = 0;
  let lastTriangles = 0;
  const samples = new Float64Array(120);
  let sampleCount = 0;
  let sampleIndex = 0;

  // Count the real GL calls instead of trusting a library counter: every draw
  // the frame issues passes through these four entry points, shadows and post
  // passes included.
  let counting = false;
  const patch = (
    proto: { [key: string]: unknown } | undefined,
    name: string,
    trianglesFrom: (first: number, count: number) => number,
  ): void => {
    if (!proto || typeof proto[name] !== 'function') return;
    const original = proto[name] as (...args: number[]) => unknown;
    proto[name] = function patched(this: unknown, ...args: number[]): unknown {
      if (counting) {
        drawCalls += 1;
        triangles += trianglesFrom(args[1] ?? 0, args[2] ?? 0);
      }
      return original.apply(this, args);
    };
  };
  const context = (
    globalThis as unknown as {
      WebGL2RenderingContext?: { prototype: { [key: string]: unknown } };
    }
  ).WebGL2RenderingContext?.prototype;
  // drawElements(mode, count, type, offset): the count is the second argument.
  // The third is the index type (5123 / 5125), which is not a triangle count.
  patch(context, 'drawElements', (count) => count / 3);
  patch(context, 'drawElementsInstanced', (count) => count / 3);
  // drawArrays(mode, first, count): here the count is the third argument.
  patch(context, 'drawArrays', (_first, count) => count / 3);
  patch(context, 'drawArraysInstanced', (_first, count) => count / 3);
  counting = true;

  // Three's own info block is reset by every render call, and the composer
  // makes many calls per frame (shadow cascades, then each post pass), so its
  // triangle count only ever holds the last pass. The patched GL counters above
  // add up every draw of the frame, which is what we want.

  // Readable counters are only correct right after a render, so this runs on
  // its own frame hook and reports the last frame it saw.
  const tick = (): void => {
    const now = performance.now();
    frameMs = now - lastFrameAt;
    lastFrameAt = now;
    samples[sampleIndex] = frameMs;
    sampleIndex = (sampleIndex + 1) % samples.length;
    sampleCount = Math.min(samples.length, sampleCount + 1);
    // Snapshot the GL counters of the frame that just finished, then zero them
    // for the next one.
    lastCalls = drawCalls;
    lastTriangles = triangles;
    drawCalls = 0;
    triangles = 0;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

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
      loaded: view.manager?.stats.loaded ?? 0,
    }),
    perf: () => {
      return {
        chunks: view.manager?.stats.rendered ?? 0,
        drawCalls: Math.max(lastCalls, drawCalls),
        triangles: Math.max(lastTriangles, triangles),
        frameMs: Number(frameMs.toFixed(2)),
        fps: Number((1000 / Math.max(0.01, frameMs)).toFixed(1)),
      };
    },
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
    fall: () => {
      const player = view.player;
      if (!player) return false;
      player.flying = false;
      player.velocity.y = 0;
      return true;
    },
    setInventory: (stacks) => {
      const model = view.inventoryModel;
      model.slots.fill(null);
      stacks.slice(0, model.slots.length).forEach((entry, index) => {
        if (entry) model.slots[index] = makeStack(entry.itemId, entry.count);
      });
      view.syncHotbar();
      return true;
    },
    openInventory: (open: boolean, size: GridSize = 2) => {
      if (!open) {
        if (view.inventoryOpen) view.closeInventory();
        return false;
      }
      if (view.inventoryOpen) view.closeInventory();
      view.openInventory(size);
      return view.inventoryOpen;
    },
    setCrafting: (items) => {
      const inventoryView = view.inventory;
      if (!inventoryView) return false;
      inventoryView.setCrafting(
        items.map((entry) => (entry ? { itemId: entry.itemId as ItemId, count: entry.count } : null)),
      );
      return true;
    },
    inventorySummary: () => {
      const stacks = view.inventoryModel.slots.filter((stack) => stack !== null);
      return {
        slots: view.inventoryModel.slots.length,
        filled: stacks.length,
        kinds: new Set(stacks.map((stack) => stack?.itemId)).size,
      };
    },
    inventorySlots: () => view.inventoryModel.slots.map((stack) => stack?.itemId ?? null),
    breakBurst: (name, x, y, z) => {
      const definition = view.registry.byName(name);
      if (!definition) return false;
      view.events.emit(Events.BlockBroken, { blockId: definition.id, position: { x, y, z } });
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
