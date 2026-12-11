/**
 * VOXELFALL shared contracts.
 *
 * This file is the seam between the renderer, the world, the workers, the UI
 * and every later phase. Treat these types as stable once published:
 * add optional fields and new event/message variants, do not rename or repurpose.
 *
 * No Three.js types here. The renderer adapts these plain shapes to Three.
 */

// ---------------------------------------------------------------------------
// Small geometry types
// ---------------------------------------------------------------------------

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type ReadonlyVec3 = Readonly<Vec3>;

// ---------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------

/** Block ids are stable integers. 0 is always air. */
export type BlockId = number;

export const AIR_BLOCK_ID: BlockId = 0;

/** Texture keys are names inside the atlas, not atlas indices. */
export type TextureKey = string;

export type FaceName = 'east' | 'west' | 'north' | 'south' | 'up' | 'down';

export const FACE_NAMES: readonly FaceName[] = ['east', 'west', 'north', 'south', 'up', 'down'];

export type BlockFaceTextures = Readonly<Record<FaceName, TextureKey>>;

/**
 * Tool families. Later phases map these to items and break speeds.
 * 'none' means bare hands / anything.
 */
export type ToolKind = 'none' | 'pick' | 'axe' | 'shovel' | 'shears' | 'blade';

export type MaterialSound = 'soft' | 'stone' | 'wood' | 'sand' | 'glass' | 'crystal' | 'water';

export interface BlockDefinition {
  /** Stable integer id; 0 is air and is never registered. */
  readonly id: BlockId;
  /** Stable lowercase key, e.g. 'meadow'. Used in saves and protocol payloads. */
  readonly name: string;
  /** UI label, original to VOXELFALL. */
  readonly displayName: string;
  /** One texture key per face. Use the same key for all sides where it fits. */
  readonly textures: BlockFaceTextures;
  /** Seconds at base tool speed. Negative means unbreakable. */
  readonly hardness: number;
  readonly tool: ToolKind;
  /** Blocks movement and supports other blocks. */
  readonly solid: boolean;
  /** Does not fully hide the neighbour face; sorted into the transparent pass. */
  readonly transparent: boolean;
  /** 0..1 self-light contribution, added on top of face light. */
  readonly emissive: number;
  /** Flows and is not placeable as a normal solid. */
  readonly liquid: boolean;
  /** 0..1 material response used by later lighting passes. */
  readonly roughness: number;
  /** 0..1 specular weight used by later lighting passes. */
  readonly specular: number;
  readonly sound: MaterialSound;
  /** Emitted block light level, 0..15. Optional extension for phase 2. */
  readonly light?: number;
  /** Render shape. Optional extension: cross sprites for torches and flowers. */
  readonly shape?: 'cube' | 'cross';
}

export interface BlockRegistry {
  readonly size: number;
  define(definition: BlockDefinition): void;
  get(id: BlockId): BlockDefinition | undefined;
  require(id: BlockId): BlockDefinition;
  byName(name: string): BlockDefinition | undefined;
  all(): readonly BlockDefinition[];
}

// ---------------------------------------------------------------------------
// Chunks
// ---------------------------------------------------------------------------

/**
 * Chunk footprint on X and Z, with a full-height column in phase 2.
 * Height changed from 16 to 64 so a column is one streamed chunk. The field
 * shapes, index layout and mesh format are unchanged.
 */
export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 64;
export const CHUNK_VOLUME = CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE;

/** Blocks per chunk column, indexed x + z * 16 + y * 256 (y slices contiguous). */
export function chunkIndex(localX: number, localY: number, localZ: number): number {
  return localX + localZ * CHUNK_SIZE + localY * CHUNK_SIZE * CHUNK_SIZE;
}

/** Chunk-space key for maps and renderer handles. */
export function chunkKey(cx: number, cy: number, cz: number): string {
  return `${cx},${cy},${cz}`;
}

export interface ChunkData {
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  /** CHUNK_VOLUME entries. 0 is air. */
  readonly blocks: Uint16Array;
  /** CHUNK_SIZE * CHUNK_SIZE highest solid block, chunk-local, 0 means empty. */
  readonly heightmap: Uint8Array;
  /** Bumped on each edit; used by later save/remesh logic. */
  revision: number;
  /** 0..15 sky light per block. Optional extension for phase 2 lighting. */
  skyLight?: Uint8Array;
  /** 0..15 emitted block light per block. Optional extension. */
  blockLight?: Uint8Array;
}

export interface ChunkNeighbours {
  east?: ChunkData;
  west?: ChunkData;
  north?: ChunkData;
  south?: ChunkData;
  up?: ChunkData;
  down?: ChunkData;
  /** Optional phase 3 diagonals: used for cross-chunk light and corner AO. */
  northEast?: ChunkData;
  northWest?: ChunkData;
  southEast?: ChunkData;
  southWest?: ChunkData;
}

// ---------------------------------------------------------------------------
// Meshing
// ---------------------------------------------------------------------------

export interface MeshBounds {
  readonly min: Vec3;
  readonly max: Vec3;
}

/**
 * One renderable chunk section. Positions are chunk-local.
 * UVs are tile-local 0..1, v=0 at the top of the tile. `layers` maps each
 * vertex to an atlas tile index, so workers never need the atlas pixels.
 */
export interface ChunkMesh {
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  /** 0..1 per-vertex ambient occlusion. */
  readonly ao: Float32Array;
  /** Per-vertex face light, around 0.6..1.8 for emissive blocks. */
  readonly light: Float32Array;
  /** Atlas tile index per vertex. */
  readonly layers: Uint16Array;
  readonly indices: Uint32Array;
  readonly vertexCount: number;
  readonly triangleCount: number;
  readonly bounds: MeshBounds;
  /** 0..1 smoothed sky light per vertex. Optional extension for phase 2. */
  readonly skyLight?: Float32Array;
  /** 0..1 smoothed block light per vertex. Optional extension for phase 2. */
  readonly blockLight?: Float32Array;
  /** Optional phase 3 wind weight per vertex. 0 is rigid, 1 is a full plant. */
  readonly sway?: Float32Array;
  /** Optional phase 3 PBR-lite material values per vertex. */
  readonly roughness?: Float32Array;
  readonly specular?: Float32Array;
  /** Optional phase 3 translucent water geometry, drawn in its own sorted pass. */
  readonly water?: ChunkMeshWater;
}

/** Separate translucent water surfaces for one chunk column. Positions are chunk-local. */
export interface ChunkMeshWater {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly skyLight: Float32Array;
  readonly blockLight: Float32Array;
  /** Water thickness in blocks at each vertex, used for shallow/deep colour and foam. */
  readonly depths: Float32Array;
  readonly indices: Uint32Array;
  readonly vertexCount: number;
  readonly triangleCount: number;
  readonly bounds: MeshBounds;
}

// ---------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------

export type QualityPreset = 'potato' | 'low' | 'medium' | 'high' | 'ultra';

/** 'flat' is kept as a legacy alias and maps to the vibrant pack. */
export type ShaderPackId = 'stylized' | 'painterly' | 'vibrant' | 'retro' | 'flat';

export type AntialiasMode = 'fxaa' | 'taa';

export interface CameraFrame {
  position: Vec3;
  target: Vec3;
  fov: number;
  near: number;
  far: number;
}

export interface RenderFrame {
  /** Seconds since the previous frame, clamped by the caller. */
  dt: number;
  /** Seconds since renderer start. */
  elapsed: number;
  camera: CameraFrame;
  /** 0..1 day clock. 0.25 is sunrise, 0.5 noon, 0.75 sunset, 0 night. */
  timeOfDay?: number;
  /** Camera is inside a liquid; optional tint hook for later phases. */
  underwater?: boolean;
  /** Player is in a blossom biome; enables drifting petals. */
  cherryBlossom?: boolean;
}

// ---------------------------------------------------------------------------
// Phase 4: items, inventory, mobs and dropped entities
// ---------------------------------------------------------------------------

/** Stable item key. Blocks use `block:<name>` so saves stay readable. */
export type ItemId = string;

export interface ItemStack {
  readonly itemId: ItemId;
  count: number;
  /** Remaining uses for tools; undefined for non-tools. */
  durability?: number;
}

export interface InventoryState {
  /** Fixed slot list; null is an empty slot. */
  slots: Array<ItemStack | null>;
  selected: number;
}

export type MobKind = 'bird' | 'herd' | 'firefly' | 'shade';

export interface MobRenderState {
  readonly id: number;
  readonly kind: MobKind;
  readonly position: Vec3;
  readonly yaw: number;
  readonly health: number;
  readonly maxHealth: number;
  /** 0..1 hit flash for feedback. */
  readonly flash?: number;
}

export type EntityKind = 'drop' | 'item';

export interface EntityRenderState {
  readonly id: number;
  readonly kind: EntityKind;
  readonly position: Vec3;
  readonly yaw: number;
  /** Item key for the cube colour/icon. */
  readonly itemId: ItemId;
  readonly count: number;
}

export type InputMode = 'keyboard' | 'touch' | 'gamepad';

/** Selection and mining feedback for the renderer. */
export interface BlockSelection {
  readonly target: ReadonlyVec3 | null;
  readonly placement: ReadonlyVec3 | null;
  /** 0..1 mining progress on the target block. */
  readonly mining: number;
}

export interface RendererInitOptions {
  quality?: QualityPreset;
  shaderPack?: ShaderPackId;
  pixelRatio?: number;
  antialias?: boolean;
}

export interface RendererInfo {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  chunksVisible: number;
}

/** Opaque-ish handle returned by uploadChunk; keep it to remove or replace a mesh. */
export interface ChunkHandle {
  readonly id: string;
  readonly position: ReadonlyVec3;
  readonly triangleCount: number;
}

export interface TextureTile {
  readonly key: TextureKey;
  readonly index: number;
  /** Pixel rect inside the atlas image, gutter included. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** CPU-side atlas. The renderer turns it into one GPU texture. */
export interface TextureAtlasSource {
  readonly imageData: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly tileSize: number;
  readonly padding: number;
  readonly columns: number;
  readonly rows: number;
  readonly tiles: readonly TextureTile[];
  readonly canvas: HTMLCanvasElement;
}

export interface Renderer {
  init(canvas: HTMLCanvasElement, options?: RendererInitOptions): Promise<void>;
  resize(width: number, height: number, pixelRatio?: number): void;
  renderFrame(frame: RenderFrame): void;
  setQualityPreset(preset: QualityPreset): void;
  setShaderPack(pack: ShaderPackId): void;
  uploadChunk(mesh: ChunkMesh): ChunkHandle;
  removeChunk(handle: ChunkHandle): void;
  clearChunks(): void;
  /** Optional extension: selection outline, placement preview and crack overlay. */
  setBlockSelection?(selection: BlockSelection | null): void;
  /** Optional phase 3 toggles, applied live without recreating materials. */
  setAntialias?(mode: AntialiasMode): void;
  setSSAO?(enabled: boolean): void;
  /** Optional phase 4 entity hooks. The renderer draws, the game owns state. */
  setMobs?(mobs: readonly MobRenderState[]): void;
  setEntities?(entities: readonly EntityRenderState[]): void;
  dispose(): void;
  readonly info: RendererInfo;
  readonly quality: QualityPreset;
  readonly shaderPack: ShaderPackId;
}

export interface RendererDeps {
  readonly atlas: TextureAtlasSource;
  readonly registry: BlockRegistry;
}

// ---------------------------------------------------------------------------
// Worker protocol
// ---------------------------------------------------------------------------

export type WorkerRequest =
  | {
      readonly type: 'generate';
      readonly requestId: number;
      readonly payload: { readonly seed: number; readonly cx: number; readonly cy: number; readonly cz: number };
    }
  | {
      readonly type: 'mesh';
      readonly requestId: number;
      readonly payload: {
        readonly chunk: ChunkData;
        readonly neighbours?: ChunkNeighbours;
        /** Optional extension: recompute sky/block light before meshing an edited chunk. */
        readonly relight?: boolean;
      };
    }
  | { readonly type: 'ping'; readonly requestId: number };

export type WorkerResponse =
  | { readonly type: 'pong'; readonly requestId: number }
  | {
      readonly type: 'generated';
      readonly requestId: number;
      /** Worker time for this job, so the caller can separate work from wait. */
      readonly payload: { readonly chunk: ChunkData; readonly ms: number };
    }
  | {
      readonly type: 'meshed';
      readonly requestId: number;
      /** Worker time for this job, so the caller can separate work from wait. */
      readonly payload: { readonly mesh: ChunkMesh; readonly ms: number };
    }
  | {
      readonly type: 'error';
      readonly requestId: number;
      readonly payload: { readonly message: string };
    };

// ---------------------------------------------------------------------------
// Game state
// ---------------------------------------------------------------------------

export type GameMode = 'boot' | 'menu' | 'loading' | 'playing' | 'paused' | 'settings' | 'credits';

export interface GameSettings {
  quality: QualityPreset;
  shaderPack: ShaderPackId;
  fov: number;
  renderDistance: number;
  sensitivity: number;
  uiScale: number;
  showFps: boolean;
  /** Optional phase 3 controls. FXAA is the default final antialias. */
  antialias?: AntialiasMode;
  ssao?: boolean;
  /** Optional phase 4 audio and input settings. */
  masterVolume?: number;
  musicVolume?: number;
  sfxVolume?: number;
  /** Saved mute state; the M key toggles it. */
  masterMuted?: boolean;
  inputMode?: InputMode;
}

export interface PlayerState {
  position: Vec3;
  yaw: number;
  pitch: number;
  onGround: boolean;
  selectedSlot: number;
  /** Optional phase 2 movement state. */
  flying?: boolean;
  sprinting?: boolean;
  sneaking?: boolean;
  inWater?: boolean;
  eyeHeight?: number;
}

export interface LoadingState {
  active: boolean;
  /** 0..1 */
  progress: number;
  stage: string;
  detail: string;
}

export interface SessionStats {
  fps: number;
  frameMs: number;
  triangles: number;
  drawCalls: number;
  chunksVisible: number;
}

export interface GameState {
  mode: GameMode;
  seed: number;
  tick: number;
  worldTime: number;
  loading: LoadingState;
  settings: GameSettings;
  player: PlayerState;
  /** Block ids for the 9 hotbar slots. */
  hotbar: readonly BlockId[];
  stats: SessionStats;
  /** Optional phase 2 UI/clock state. */
  timeOfDay?: number;
  inventoryOpen?: boolean;
  tool?: ToolKind;
  /** Optional phase 4 item state. The old block hotbar stays for compatibility. */
  inventory?: InventoryState;
  health?: number;
  maxHealth?: number;
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

export enum Events {
  AppReady = 'app:ready',
  ModeChanged = 'game:mode-changed',
  LoadingProgress = 'game:loading-progress',
  LoadingComplete = 'game:loading-complete',
  QualityChanged = 'renderer:quality-changed',
  ShaderPackChanged = 'renderer:shader-pack-changed',
  RendererResized = 'renderer:resized',
  HotbarSlotChanged = 'player:hotbar-slot-changed',
  BlockBroken = 'world:block-broken',
  BlockPlaced = 'world:block-placed',
  ChunkGenerated = 'world:chunk-generated',
  ChunkMeshed = 'world:chunk-meshed',
  ChunkUploaded = 'world:chunk-uploaded',
  Notice = 'ui:notice',
  ErrorRaised = 'app:error',
}

export interface GameEventMap {
  [Events.AppReady]: { at: number };
  [Events.ModeChanged]: { previous: GameMode; mode: GameMode };
  [Events.LoadingProgress]: { progress: number; stage: string; detail: string };
  [Events.LoadingComplete]: { elapsedMs: number; chunks: number };
  [Events.QualityChanged]: { preset: QualityPreset };
  [Events.ShaderPackChanged]: { pack: ShaderPackId };
  [Events.RendererResized]: { width: number; height: number };
  [Events.HotbarSlotChanged]: { slot: number; blockId: BlockId };
  [Events.BlockBroken]: { blockId: BlockId; position: Vec3 };
  [Events.BlockPlaced]: { blockId: BlockId; position: Vec3 };
  [Events.ChunkGenerated]: { cx: number; cy: number; cz: number };
  [Events.ChunkMeshed]: { cx: number; cy: number; cz: number; triangleCount: number };
  [Events.ChunkUploaded]: { cx: number; cy: number; cz: number };
  [Events.Notice]: { text: string; tone: 'info' | 'warn' | 'error' };
  [Events.ErrorRaised]: { message: string };
}

export type EventPayload<K extends keyof GameEventMap> = GameEventMap[K];
export type EventListener<K extends keyof GameEventMap> = (payload: GameEventMap[K]) => void;
export type Unsubscribe = () => void;

/** Typed synchronous bus. UI and systems talk through this, not through globals. */
export class EventBus {
  private listeners = new Map<keyof GameEventMap, Set<(payload: never) => void>>();

  on<K extends keyof GameEventMap>(type: K, listener: EventListener<K>): Unsubscribe {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener as (payload: never) => void);
    return () => this.off(type, listener);
  }

  once<K extends keyof GameEventMap>(type: K, listener: EventListener<K>): Unsubscribe {
    const off = this.on(type, (payload) => {
      off();
      listener(payload);
    });
    return off;
  }

  off<K extends keyof GameEventMap>(type: K, listener: EventListener<K>): void {
    this.listeners.get(type)?.delete(listener as (payload: never) => void);
  }

  emit<K extends keyof GameEventMap>(type: K, payload: GameEventMap[K]): void {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const listener of set) {
      (listener as (value: GameEventMap[K]) => void)(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
