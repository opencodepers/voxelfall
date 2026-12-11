/**
 * App core: the state every other layer of the app shares.
 *
 * The shell is built as a chain of small classes, one file per layer. This is
 * the bottom of the chain: all fields, the constructor, and the few helpers
 * that every layer uses.
 */

import { buildAtlas, type BuiltAtlas } from '../art/atlas';
import {
  EventBus,
  Events,
  type BlockRegistry,
  type GameMode,
  type GameSettings,
  type GameState,
  type InputMode,
  type TextureKey,
  type Vec3,
} from '../contracts';
import { createDefaultRegistry } from '../world/blocks';
import { createInitialGameState } from '../game/state';
import { createStartingInventory, type InventoryModel } from '../game/items';
import { MobManager } from '../game/mobs';
import { AnimalManager } from '../game/animals';
import { ParticlePool } from '../game/particles';
import { DropManager } from '../game/drops';
import { GamepadInput } from '../input/gamepad';
import { DEFAULT_TEXTURE_PACK, type TexturePackId } from '../game/texture-pack';
import { VoxelRenderer } from '../render/voxel-renderer';
import { ChunkWorkerPool } from '../workers/chunk-worker-pool';
import type { ChunkManager } from '../world/chunk-manager';
import type { BlockInteraction } from '../player/interaction';
import type { Player } from '../player/player';
import type { TouchControls } from '../input/touch-controls';
import type { Biome, SpawnPoint } from '../world/worldgen';
import type { CreditsPanel } from '../ui/credits-panel';
import type { HudView } from '../ui/hud-view';
import type { InventoryView } from '../ui/inventory-view';
import type { LoadingView } from '../ui/loading-view';
import type { MainMenuView } from '../ui/main-menu';
import type { PauseMenu } from '../ui/pause-menu';
import type { SettingsPanel } from '../ui/settings-panel';
import type { WorldSave } from '../game/save';

export const DAY_LENGTH_SECONDS = 420;
export const DEFAULT_SEED = 36657;
export const START_TIME_OF_DAY = 0.73;
export const MAX_HEALTH = 20;

export function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, milliseconds);
  });
}

export function parseSeed(raw: string): number {
  const trimmed = raw.trim();
  if (/^-?\d+$/.test(trimmed)) {
    return Math.abs(Number.parseInt(trimmed, 10)) >>> 0;
  }
  if (!trimmed) return DEFAULT_SEED;
  let hash = 2166136261;
  for (let index = 0; index < trimmed.length; index += 1) {
    hash ^= trimmed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export abstract class AppCore {
  protected readonly events = new EventBus();
  protected readonly canvas: HTMLCanvasElement;
  protected readonly uiRoot: HTMLElement;
  protected readonly handcraftedAtlas: BuiltAtlas;
  protected readonly atlasView: BuiltAtlas;
  protected atlas: BuiltAtlas;
  protected packAtlas: BuiltAtlas | null = null;
  protected texturePack: TexturePackId = DEFAULT_TEXTURE_PACK;
  protected readonly registry: BlockRegistry;
  protected readonly renderer: VoxelRenderer;
  protected readonly pool: ChunkWorkerPool;

  protected state: GameState;
  protected menu: MainMenuView | null = null;
  protected loadingView: LoadingView | null = null;
  protected hud: HudView | null = null;
  protected overlay: SettingsPanel | CreditsPanel | PauseMenu | null = null;
  protected inventory: InventoryView | null = null;
  protected touch: TouchControls | null = null;
  protected readonly gamepad = new GamepadInput();

  protected manager: ChunkManager | null = null;
  protected menuManager: ChunkManager | null = null;
  protected player: Player | null = null;
  protected interaction: BlockInteraction | null = null;
  protected inventoryModel: InventoryModel = createStartingInventory();
  protected readonly mobs = new MobManager({ seed: DEFAULT_SEED });
  protected readonly animals = new AnimalManager();
  protected readonly particles = new ParticlePool(this.events);
  protected readonly drops = new DropManager();
  protected seed = DEFAULT_SEED;
  protected worldName = 'My valley';
  protected timeOfDay = START_TIME_OF_DAY;
  protected currentBiome: Biome = 'meadow';
  protected biomeTimer = 0;
  protected spawnPoint: SpawnPoint = { x: 8, y: 30, z: 8, yaw: 0, biome: 'meadow' };
  protected health = MAX_HEALTH;
  protected maxHealth = MAX_HEALTH;

  protected readonly keys = new Set<string>();
  protected jumpBuffered = false;
  protected lastSpaceTap = 0;
  protected mining = false;
  protected touchMining = false;
  protected placeQueued = false;
  protected locked = false;
  protected inventoryOpen = false;
  /** True while a villager or chest panel is open: no look, no walk. */
  protected panelOpen = false;
  /** Trades done per villager, in villager order. */
  protected trades: number[] = [0, 0, 0];
  /** True once the house chest gift is taken. */
  protected chestOpened = false;
  protected settingsFromPlay = false;
  protected settingsStatsStop: (() => void) | null = null;
  protected inputMode: InputMode = 'keyboard';
  protected touchMove = { x: 0, y: 0 };
  protected attackCooldown = 0;
  protected footstepDistance = 0;
  protected wasInWater = false;
  protected ambientTimer = 0;
  protected lastPosition: Vec3 = { x: 0, y: 0, z: 0 };

  protected frameHandle = 0;
  protected lastFrame = 0;
  protected elapsed = 0;
  protected statsTimer = 0;
  protected saveTimer = 0;
  protected saveHandle = 0;
  protected sceneReady = false;
  protected started = false;
  protected disposed = false;
  protected menuReady = false;
  protected menuCenter: Vec3 = { x: 0, y: 40, z: 0 };

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.canvas = canvas;
    this.uiRoot = uiRoot;
    this.handcraftedAtlas = buildAtlas();
    this.atlas = this.handcraftedAtlas;
    const atlasView = Object.create(this.handcraftedAtlas) as BuiltAtlas;
    Object.defineProperty(atlasView, 'previewUrl', {
      value: (key: TextureKey, scale?: number) => this.atlas.previewUrl(key, scale),
    });
    this.atlasView = atlasView;
    this.registry = createDefaultRegistry();
    this.renderer = new VoxelRenderer({ atlas: this.atlas, registry: this.registry });
    this.pool = new ChunkWorkerPool();
    this.state = createInitialGameState();
  }

  protected abstract stepFrame: (now: number) => void;
  protected abstract play(seedInput: string, save?: WorldSave, name?: string): Promise<void>;
  protected abstract openSettings(): void;
  protected abstract toggleInventory(): void;
  protected abstract closeInventory(): void;
  /** E: talk to a villager, open a chest, or open the inventory. */
  protected tryInteract(): void {
    this.toggleInventory();
  }
  /** Close the villager or chest panel. */
  protected closePanel(): void {
    this.panelOpen = false;
  }
  protected abstract selectSlot(slot: number): void;
  protected abstract cycleSlot(direction: number): void;
  protected abstract requestLock(): void;
  protected abstract toggleDebugOverlay(): void;
  protected abstract returnToMenu(): void;
  protected abstract openPause(): void;
  protected abstract resumeGame(): void;

  protected touchPreference(): boolean | undefined {
    return (this.state.settings as GameSettings & { touchControls?: boolean }).touchControls;
  }

  protected setTouchPreference(on: boolean): void {
    (this.state.settings as GameSettings & { touchControls?: boolean }).touchControls = on;
  }

  protected clearOverlay(): void {
    this.overlay?.dispose();
    this.overlay = null;
  }

  protected setMode(mode: GameMode): void {
    const previous = this.state.mode;
    if (previous === mode) return;
    this.state.mode = mode;
    this.events.emit(Events.ModeChanged, { previous, mode });
  }

  protected showError(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    this.events.emit(Events.ErrorRaised, { message });
    this.uiRoot.querySelector('.vf-error')?.remove();
    const banner = document.createElement('div');
    banner.className = 'vf-error';
    banner.setAttribute('role', 'alert');
    banner.textContent = `The world stopped: ${message}`;
    this.uiRoot.append(banner);
  }
}
