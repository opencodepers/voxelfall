/**
 * Shapes shared by the test-only debug hook modules.
 *
 * The app shell keeps its state private, so the probes read it through the
 * structural view below. Only test code should reach into the instance.
 */

import type { BlockRegistry, EventBus, GameMode, GameState, Vec3 } from '../contracts';
import type { GridSize } from '../game/crafting-grid';
import type { InventoryModel } from '../game/items';
import type { Player } from '../player/player';
import type { BlockInteraction } from '../player/interaction';
import type { VoxelRenderer } from '../render/voxel-renderer';
import type { InventoryView } from '../ui/inventory-view';
import type { ChunkManager } from '../world/chunk-manager';
import type { Biome, SpawnPoint } from '../world/worldgen';

/** One frame of renderer counters, read from the patched GL entry points. */
export interface FrameStats {
  chunks: number;
  drawCalls: number;
  triangles: number;
  frameMs: number;
  fps: number;
}

/** Eye, aim and the stored interaction hit, so a stale hit is visible. */
export interface TargetReport {
  eye: Vec3;
  direction: Vec3;
  yaw: number;
  pitch: number;
  /** The game's own mining reach, in blocks. */
  reach: number;
  /** A ray cast right now from the current eye and look direction. */
  fresh: { block: Vec3; distance: number; adjacent: Vec3 } | null;
  /** The hit the frame loop stored for mining and placement. */
  stored: { block: Vec3; distance: number; adjacent: Vec3 } | null;
  /** True when the stored hit lies inside the reach. */
  inside: boolean;
}

/** Shape of the probe object that tools drive. */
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
    loaded: number;
  };
  perf(): FrameStats;
  /** True while the canvas holds pointer lock, the real look path. */
  locked(): boolean;
  teleport(x: number, y: number, z: number): boolean;
  fall(): boolean;
  breakBurst(name: string, x: number, y: number, z: number): boolean;
  setInventory(stacks: Array<{ itemId: string; count: number } | null>): boolean;
  openInventory(open: boolean, size?: GridSize): boolean;
  setCrafting(items: Array<{ itemId: string; count: number } | null>): boolean;
  inventorySummary(): { slots: number; filled: number; kinds: number };
  inventorySlots(): Array<string | null>;
  inventoryCount(itemId: string): number;
  look(yaw: number, pitch: number): boolean;
  /** Turn the camera toward a block centre, like a mouse move would. */
  aimAt(x: number, y: number, z: number): { yaw: number; pitch: number } | null;
  /** The live interaction target plus a fresh ray cast for comparison. */
  target(): TargetReport | null;
  /** Block name at a world cell, or null when it is air or unloaded. */
  blockAt(x: number, y: number, z: number): string | null;
  /** Hold or release a real input key, for walking and looking. */
  press(code: string, down: boolean): boolean;
  /** Choose a hotbar slot through the real select path. */
  select(slot: number): boolean;
  /** Hold the mine input for a number of milliseconds. */
  mine(milliseconds?: number): Promise<boolean>;
  /** Hold or release the mine input, for polling a slow software frame loop. */
  setMining(on: boolean): boolean;
  /** Queue one placement, like a right click. */
  place(): boolean;
  /** Click the crafting result button when a recipe is ready. */
  craft(): boolean;
  /** Run the real save and report the stored size. */
  save(): Promise<{ bytes: number; version: number } | null>;
  /** Press E through the real input path; true when a panel opened. */
  talk(): boolean;
  /** Click the panel's yes button, like a player would. */
  tradeYes(): boolean;
  /** The open panel, or null when none is open. */
  panel(): { title: string; message: string; canTrade: boolean } | null;
  /** Close the open panel through its close button. */
  closePanel(): boolean;
  /** Trade counts per villager, the chest flag and the panel flag. */
  tradeState(): { trades: number[]; chestOpened: boolean; panelOpen: boolean };
  /** The three board lines, in order. */
  boardLines(): string[];
  /**
   * The board label's own anchor, its facing normal and the four label corners
   * as screen fractions (0 at the left or top, 1 at the right or bottom).
   * `inside` is true when every corner sits in the centre third of the frame.
   */
  boardLabel(): {
    anchor: Vec3;
    normal: Vec3;
    corners: Array<{ x: number; y: number }>;
    inside: boolean;
  } | null;
  /** Capture-only: show or hide the aimed-block and hover outlines. */
  setSelectionVisible(visible: boolean): boolean;
  /** Capture-only: skip the campfire plume. */
  hideFireSprites(hidden: boolean): boolean;
  /** Capture-only: skip the warm-light motes near torches and lanterns. */
  hideMotes(hidden: boolean): boolean;
  setTime(hours: number): number;
  /** Force a weather state: clear, cloudy, rain or storm. */
  setWeather(name: string): string;
  preset(name: string): string;
  surface(x: number, z: number): number;
  settle(x: number, z: number, radius?: number): Promise<boolean>;
  /** Resolve when the built record of the chunk that holds x,z exists. */
  waitBuilt(
    x: number,
    z: number,
    timeoutMs?: number,
  ): Promise<{ x: number; z: number; loaded: number; ms: number }>;
  /** Open the chest at a block position, as the interact key does. */
  openChest(x: number, y: number, z: number): boolean;
  /** The contents of a chest: 27 slots, null for an empty one. */
  chestAt(x: number, y: number, z: number): Array<{ itemId: string; count: number } | null>;
  /** Move one stack between the open chest and the inventory: 'chest:0', 'inv:3'. */
  moveItem(from: string, to: string): boolean;
  /** A standable cave cell with a roof, two air cells ahead and a wall. */
  findCave(): {
    x: number;
    y: number;
    z: number;
    ahead: { dx: number; dz: number };
    torch: { x: number; y: number; z: number };
  } | null;
  findBlocks(
    names: string[],
    centreX: number,
    centreZ: number,
    radius: number,
  ): Array<{ name: string; x: number; y: number; z: number }>;
}

/** The parts of the app shell these probes touch. */
export interface AppView {
  sceneReady: boolean;
  state: GameState;
  seed: number;
  spawnPoint: SpawnPoint;
  player: Player | null;
  manager: ChunkManager | null;
  openChest?(block: { x: number; y: number; z: number }): void;
  chestOpenKey?(): string;
  saveSoon?(): void;
  renderer: VoxelRenderer;
  registry: BlockRegistry;
  inventoryModel: InventoryModel;
  interaction: BlockInteraction | null;
  inventoryOpen: boolean;
  inventory: InventoryView | null;
  locked: boolean;
  mining: boolean;
  placeQueued: boolean;
  readonly keys: Set<string>;
  syncHotbar(): void;
  toggleInventory(): void;
  openInventory(size: GridSize): void;
  closeInventory(): void;
  selectSlot(slot: number): void;
  saveNow(): Promise<void>;
  tradeState(): { trades: number[]; chestOpened: boolean; panelOpen: boolean };
  events: EventBus;
  currentBiome: Biome;
  timeOfDay: number;
  lastPosition: Vec3;
}
