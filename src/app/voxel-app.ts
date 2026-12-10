/**
 * App shell: owns the renderer, the chunk manager, the player and the screens.
 * Menu -> loading -> playing; pointer lock drives mouse look; the day clock
 * advances while the world is being played.
 */

import { buildAtlas, type BuiltAtlas } from '../art/atlas';
import { loadPackAtlas } from '../art/pack-atlas';
import {
  EventBus,
  Events,
  type AntialiasMode,
  type BlockRegistry,
  type CameraFrame,
  type GameMode,
  type GameState,
  type InputMode,
  type QualityPreset,
  type ShaderPackId,
  type TextureKey,
  type ToolKind,
  type Vec3,
} from '../contracts';
import { detectQualityPreset, QUALITY_OPTIONS, qualityConfig } from '../render/quality';
import { SHADER_PACKS } from '../render/shader-packs';
import { VoxelRenderer } from '../render/voxel-renderer';
import { ChunkManager } from '../world/chunk-manager';
import { createDefaultRegistry } from '../world/blocks';
import { biomeAt, findSpawn, type Biome, type SpawnPoint } from '../world/worldgen';
import { ChunkWorkerPool } from '../workers/chunk-worker-pool';
import { createInitialGameState, DEFAULT_SETTINGS } from '../game/state';
import { Player } from '../player/player';
import { BlockInteraction } from '../player/interaction';
import { CreditsPanel } from '../ui/credits-panel';
import { HudView } from '../ui/hud-view';
import { InventoryView } from '../ui/inventory-view';
import { LoadingView } from '../ui/loading-view';
import { MainMenuView } from '../ui/main-menu';
import { SettingsPanel } from '../ui/settings-panel';
import {
  InventoryModel,
  blockForItem,
  createStartingInventory,
  itemForBlock,
  itemName,
  recipeById,
  toolForItem,
} from '../game/items';
import { MobManager } from '../game/mobs';
import { DropManager } from '../game/drops';
import { audio, type AmbientScene } from '../audio/audio';
import { hasSave, loadSettings, loadWorld, saveSettings, saveWorld, SAVE_VERSION, type WorldSave } from '../game/save';
import {
  DEFAULT_TEXTURE_PACK,
  TEXTURE_PACK_OPTIONS,
  readTexturePackPreference,
  saveTexturePackPreference,
  texturePackLabel,
  type TexturePackId,
} from '../game/texture-pack';
import { TouchControls } from '../input/touch-controls';
import { GamepadInput, detectInputMode } from '../input/gamepad';

const DAY_LENGTH_SECONDS = 420;
const DEFAULT_SEED = 36657;
const START_TIME_OF_DAY = 0.73;
const MAX_HEALTH = 20;

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, milliseconds);
  });
}

function parseSeed(raw: string): number {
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

export class VoxelApp {
  private readonly events = new EventBus();
  private readonly canvas: HTMLCanvasElement;
  private readonly uiRoot: HTMLElement;
  /** Code-drawn atlas. Kept for the "Handcrafted" option and as pack fallback. */
  private readonly handcraftedAtlas: BuiltAtlas;
  /** Small view over the active atlas, so hotbar icons follow a pack switch. */
  private readonly atlasView: BuiltAtlas;
  private atlas: BuiltAtlas;
  private packAtlas: BuiltAtlas | null = null;
  private texturePack: TexturePackId = DEFAULT_TEXTURE_PACK;
  private readonly registry: BlockRegistry;
  private readonly renderer: VoxelRenderer;
  private readonly pool: ChunkWorkerPool;

  private state: GameState;
  private menu: MainMenuView | null = null;
  private loadingView: LoadingView | null = null;
  private hud: HudView | null = null;
  private overlay: SettingsPanel | CreditsPanel | null = null;
  private inventory: InventoryView | null = null;
  private touch: TouchControls | null = null;
  private readonly gamepad = new GamepadInput();

  private manager: ChunkManager | null = null;
  private menuManager: ChunkManager | null = null;
  private player: Player | null = null;
  private interaction: BlockInteraction | null = null;
  private inventoryModel: InventoryModel = createStartingInventory();
  private readonly mobs = new MobManager({ seed: DEFAULT_SEED });
  private readonly drops = new DropManager();
  private seed = DEFAULT_SEED;
  private timeOfDay = START_TIME_OF_DAY;
  private currentBiome: Biome = 'meadow';
  private biomeTimer = 0;
  private spawnPoint: SpawnPoint = { x: 8, y: 30, z: 8, yaw: 0, biome: 'meadow' };
  private health = MAX_HEALTH;
  private maxHealth = MAX_HEALTH;

  private readonly keys = new Set<string>();
  private jumpBuffered = false;
  private lastSpaceTap = 0;
  private mining = false;
  private touchMining = false;
  private placeQueued = false;
  private locked = false;
  private inventoryOpen = false;
  private settingsFromPlay = false;
  private inputMode: InputMode = 'keyboard';
  private touchMove = { x: 0, y: 0 };
  private attackCooldown = 0;
  private footstepDistance = 0;
  private wasInWater = false;
  private ambientTimer = 0;
  private lastPosition: Vec3 = { x: 0, y: 0, z: 0 };

  private frameHandle = 0;
  private lastFrame = 0;
  private elapsed = 0;
  private statsTimer = 0;
  private saveTimer = 0;
  private saveHandle = 0;
  private sceneReady = false;
  private started = false;
  private disposed = false;
  private menuReady = false;
  private menuCenter: Vec3 = { x: 0, y: 40, z: 0 };

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.canvas = canvas;
    this.uiRoot = uiRoot;
    this.handcraftedAtlas = buildAtlas();
    this.atlas = this.handcraftedAtlas;
    // Only previewUrl is read by the UI, and it always asks the active atlas.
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

  async start(): Promise<void> {
    if (this.started) throw new Error('VOXELFALL app is already started.');
    this.started = true;

    const persisted = loadSettings();
    if (persisted) this.state.settings = { ...this.state.settings, ...persisted };

    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;

    const detected = persisted?.quality ?? detectQualityPreset();
    this.state.settings.quality = detected;
    this.state.settings.renderDistance ??= qualityConfig(detected).viewDistance;
    this.state.settings.ssao ??= qualityConfig(detected).ssao;
    this.state.settings.antialias ??= 'fxaa';
    this.state.settings.masterVolume ??= 0.8;
    this.state.settings.musicVolume ??= 0.55;
    this.state.settings.sfxVolume ??= 0.85;
    this.inputMode = this.state.settings.inputMode ?? detectInputMode();
    this.state.settings.inputMode = this.inputMode;

    // Block art: the pack is the default look, the handcrafted atlas a fallback.
    this.texturePack = readTexturePackPreference();
    await this.applyTexturePack(this.texturePack, false);

    await this.renderer.init(this.canvas, {
      quality: detected,
      shaderPack: this.state.settings.shaderPack,
      pixelRatio: window.devicePixelRatio,
      antialias: false,
    });
    this.renderer.setAntialias(this.state.settings.antialias ?? 'fxaa');
    this.renderer.setSSAO(this.state.settings.ssao ?? false);
    this.renderer.resize(width, height, window.devicePixelRatio);
    this.renderer.setBlockSelection(null);
    audio.setVolumes(
      this.state.settings.masterVolume ?? 0.8,
      this.state.settings.musicVolume ?? 0.55,
      this.state.settings.sfxVolume ?? 0.85,
    );

    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('beforeunload', this.onBeforeUnload);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    this.canvas.addEventListener('click', this.onCanvasClick);

    this.showMenu();
    void this.prepareMenuWorld();
    this.events.emit(Events.AppReady, { at: performance.now() });

    this.lastFrame = performance.now();
    this.frameHandle = requestAnimationFrame(this.tick);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frameHandle);
    window.clearTimeout(this.saveHandle);
    void this.saveNow();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('beforeunload', this.onBeforeUnload);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    window.removeEventListener('mousedown', this.onMouseDown);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.canvas.removeEventListener('click', this.onCanvasClick);

    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.menuManager?.dispose();
    this.menuManager = null;
    this.manager?.dispose();
    this.manager = null;
    this.touch?.dispose();
    this.touch = null;
    this.gamepad.dispose();
    this.menu?.dispose();
    this.loadingView?.dispose();
    this.hud?.dispose();
    this.inventory?.dispose();
    this.overlay?.dispose();
    this.pool.dispose();
    this.renderer.dispose();
    audio.stopAmbient();
    this.events.clear();
  }

  private showMenu(): void {
    this.clearOverlay();
    this.menu?.dispose();
    this.hud?.dispose();
    this.hud = null;
    this.touch?.dispose();
    this.touch = null;
    this.setMode('menu');
    this.menu = new MainMenuView({
      onPlay: (seed) => {
        void this.play(seed);
      },
      onContinue: () => {
        void this.continueGame();
      },
      onSettings: () => this.openSettings(),
      onCredits: () => this.openCredits(),
    });
    this.uiRoot.append(this.menu.element);
    void hasSave().then((available) => this.menu?.setContinueAvailable(available));
  }

  private async prepareMenuWorld(): Promise<void> {
    if (this.menuManager || this.sceneReady || this.disposed) return;
    const spawn = findSpawn(DEFAULT_SEED);
    // Aim the orbit at the village the player will spawn beside, not empty grass.
    this.menuCenter = {
      x: spawn.x - Math.sin(spawn.yaw) * 14,
      y: spawn.y + 4,
      z: spawn.z - Math.cos(spawn.yaw) * 14,
    };
    const manager = new ChunkManager(this.pool, this.renderer, DEFAULT_SEED, 4);
    this.menuManager = manager;
    try {
      await manager.ensureReady(spawn.x, spawn.z, 3, () => undefined);
      this.menuReady = true;
    } catch {
      this.menuReady = false;
    }
  }

  private async continueGame(): Promise<void> {
    const result = await loadWorld();
    if (!result.ok || !result.save) {
      this.menu?.setStatus(result.reason ?? 'No save found.');
      return;
    }
    this.menu?.dispose();
    this.menu = null;
    await this.play(String(result.save.seed), result.save);
  }

  private async play(seedInput: string, save?: WorldSave): Promise<void> {
    if (this.state.mode === 'loading' || this.sceneReady) return;
    this.seed = save?.seed ?? parseSeed(seedInput);
    this.state.seed = this.seed;
    this.state.hotbar = [...this.state.hotbar];
    this.inventoryModel = save ? new InventoryModel(save.inventory) : createStartingInventory();
    this.state.inventory = this.inventoryModel.toState();
    this.health = MAX_HEALTH;
    this.maxHealth = MAX_HEALTH;

    this.menu?.dispose();
    this.menu = null;
    this.clearOverlay();
    const reuseMenuWorld = this.menuManager !== null && this.seed === DEFAULT_SEED;
    if (!reuseMenuWorld) {
      this.menuManager?.dispose();
      this.menuManager = null;
      this.renderer.clearChunks();
    }
    this.setMode('loading');
    this.state.loading = { active: true, progress: 0, stage: 'Finding a valley', detail: 'Reading the seed' };

    this.loadingView = new LoadingView();
    this.loadingView.update(0, this.state.loading.stage, this.state.loading.detail);
    this.uiRoot.append(this.loadingView.element);

    void audio.init();
    this.requestLock();

    const startedAt = performance.now();
    try {
      await wait(80);
      const spawn: SpawnPoint = findSpawn(this.seed);
      this.spawnPoint = spawn;
      this.currentBiome = spawn.biome;

      this.loadingView?.update(0.08, 'Raising the valley', 'Streaming the first columns');
      const manager = reuseMenuWorld && this.menuManager
        ? this.menuManager
        : new ChunkManager(this.pool, this.renderer, this.seed, this.state.settings.renderDistance);
      if (reuseMenuWorld) this.menuManager = null;
      manager.setRenderDistance(this.state.settings.renderDistance);
      this.manager = manager;

      const target = save?.player.position ?? { x: spawn.x, y: spawn.y, z: spawn.z };
      await manager.ensureReady(target.x, target.z, 2, (progress, ready, total) => {
        const percent = 0.08 + progress * 0.84;
        this.loadingView?.update(percent, 'Raising the valley', `${ready} of ${total} columns`);
      });

      if (save) manager.applyEdits(save.edits);

      this.loadingView?.update(0.94, 'Settling the ground', 'Clearing the spawn glade');
      if (!save) {
        const surface = Math.floor(spawn.y) - 1;
        manager.clearSpawnArea(spawn.x, spawn.z, surface, 3, 8);
      }
      manager.update(target.x, target.z);
      await wait(450);

      const player = new Player(
        manager,
        this.registry,
        { x: target.x, y: target.y, z: target.z },
        save?.player.yaw ?? spawn.yaw,
        this.state.settings.fov,
      );
      player.pitch = save?.player.pitch ?? -0.12;
      this.player = player;
      this.lastPosition = { ...player.position };

      this.interaction = new BlockInteraction(this.registry, manager, (kind, blockId, position) => {
        const definition = this.registry.get(blockId);
        const label = definition?.displayName ?? 'Block';
        if (kind === 'break') {
          const itemId = itemForBlock(blockId);
          if (itemId) {
            const left = this.inventoryModel.add(itemId, 1);
            if (left > 0) this.drops.spawn(itemId, left, position);
          }
          if (this.inventoryModel.selectedStack?.durability !== undefined) {
            const broke = this.inventoryModel.damageSelected(1);
            if (broke) this.hud?.showNotice('Your tool broke');
          }
          audio.breakBlock(definition?.sound ?? 'stone');
          this.syncHotbar();
          this.saveSoon();
        } else {
          const stack = this.inventoryModel.selectedStack;
          if (stack) this.inventoryModel.remove(stack.itemId, 1);
          audio.place(definition?.sound ?? 'stone');
          this.syncHotbar();
          this.saveSoon();
        }
        this.events.emit(kind === 'break' ? Events.BlockBroken : Events.BlockPlaced, { blockId, position });
        this.hud?.showNotice(kind === 'break' ? `Mined ${label}` : `Placed ${label}`);
      });

      this.timeOfDay = save?.timeOfDay ?? START_TIME_OF_DAY;
      this.state.timeOfDay = this.timeOfDay;
      this.state.player = {
        position: { ...player.position },
        yaw: player.yaw,
        pitch: player.pitch,
        onGround: false,
        selectedSlot: this.inventoryModel.selected,
        flying: false,
        sprinting: false,
        sneaking: false,
        inWater: false,
        eyeHeight: 1.62,
      };

      this.loadingView?.dispose();
      this.loadingView = null;
      this.state.loading = { active: false, progress: 1, stage: 'World ready', detail: '' };
      this.sceneReady = true;

      this.hud = new HudView({
        atlas: this.atlasView,
        registry: this.registry,
        hotbar: this.state.hotbar,
        seed: this.seed,
        inventory: this.inventoryModel,
        onSelect: (slot) => this.selectSlot(slot),
      });
      this.hud.setSelected(this.inventoryModel.selected);
      this.hud.setHealth(this.health, this.maxHealth);
      this.hud.setTool(this.currentTool());
      this.hud.setClock(this.timeOfDay);
      this.uiRoot.append(this.hud.element);
      this.syncHotbar();

      this.createTouchControls();
      this.setMode('playing');
      this.renderer.setBlockSelection(null);
      this.hud.showNotice(this.inputHint());

      this.events.emit(Events.LoadingComplete, {
        elapsedMs: performance.now() - startedAt,
        chunks: manager.stats.rendered,
      });
    } catch (error) {
      this.loadingView?.dispose();
      this.loadingView = null;
      this.manager?.dispose();
      this.manager = null;
      this.state.loading = { active: false, progress: 0, stage: '', detail: '' };
      this.showError(error);
      this.showMenu();
    }
  }

  private createTouchControls(): void {
    this.touch?.dispose();
    this.touch = new TouchControls({
      root: this.uiRoot,
      onMove: (x, y) => {
        this.touchMove.x = x;
        this.touchMove.y = y;
      },
      onLook: (dx, dy) => {
        if (!this.player) return;
        const sensitivity = 0.0021 * this.state.settings.sensitivity;
        this.player.yaw -= dx * sensitivity;
        this.player.pitch = Math.max(
          -Math.PI / 2 + 0.01,
          Math.min(Math.PI / 2 - 0.01, this.player.pitch - dy * sensitivity),
        );
      },
      onJump: () => {
        this.jumpBuffered = true;
      },
      onMine: (down) => {
        this.touchMining = down;
      },
      onPlace: () => {
        this.placeQueued = true;
      },
      onInventory: () => this.toggleInventory(),
      onSettings: () => this.openSettings(),
    });
    this.touch.setVisible(this.inputMode === 'touch');
  }

  private inputHint(): string {
    if (this.inputMode === 'touch') return 'Left stick moves · drag the right side to look';
    if (this.inputMode === 'gamepad') return 'Left stick moves · right stick looks · RT mines';
    return this.locked ? 'Double-tap Space to fly · T cycles hotbar' : 'Click the world to look around';
  }

  private currentTool(): ToolKind {
    const stack = this.inventoryModel.selectedStack;
    if (!stack) return 'none';
    const tool = toolForItem(stack.itemId);
    if (!tool) return 'none';
    return tool.kind === 'blade' ? 'blade' : tool.kind;
  }

  private applyTool(): void {
    if (!this.interaction) return;
    const tool = this.currentTool();
    this.interaction.tool = tool === 'pick' || tool === 'axe' || tool === 'shovel' || tool === 'shears' ? tool : 'hand';
    this.state.tool = tool;
    this.hud?.setTool(tool);
  }

  private syncHotbar(): void {
    this.state.inventory = this.inventoryModel.toState();
    this.state.player.selectedSlot = this.inventoryModel.selected;
    this.hud?.setItems(this.inventoryModel.slots.slice(0, 9));
    this.hud?.setSelected(this.inventoryModel.selected);
    this.applyTool();
  }

  private selectSlot(slot: number): void {
    if (slot < 0 || slot >= 9) return;
    this.inventoryModel.setSelected(slot);
    this.syncHotbar();
    const stack = this.inventoryModel.selectedStack;
    this.hud?.showNotice(stack ? itemName(stack.itemId) : 'Empty slot');
    this.events.emit(Events.HotbarSlotChanged, { slot, blockId: 0 });
  }

  private cycleSlot(direction: number): void {
    const next = (this.inventoryModel.selected + direction + 9) % 9;
    this.selectSlot(next);
  }

  private toggleInventory(): void {
    if (this.inventory) {
      this.closeInventory();
      return;
    }
    this.inventoryOpen = true;
    this.state.inventoryOpen = true;
    this.mining = false;
    this.touchMining = false;
    this.placeQueued = false;
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();

    this.inventory = new InventoryView({
      atlas: this.atlasView,
      registry: this.registry,
      inventory: this.inventoryModel,
      onSelectSlot: (slot) => {
        this.inventoryModel.swapWithSelected(slot);
        this.syncHotbar();
      },
      onCraft: (recipeId) => {
        const recipe = recipeById(recipeId);
        if (!recipe) return false;
        const crafted = this.inventoryModel.craft(recipe);
        if (crafted) {
          audio.uiClick();
          this.syncHotbar();
          this.saveSoon();
        }
        return crafted;
      },
      onClose: () => this.closeInventory(),
    });
    this.uiRoot.append(this.inventory.element);
  }

  private closeInventory(): void {
    this.inventory?.dispose();
    this.inventory = null;
    this.inventoryOpen = false;
    this.state.inventoryOpen = false;
    this.syncHotbar();
    this.requestLock();
  }

  private requestLock(): void {
    if (document.pointerLockElement === this.canvas) return;
    try {
      this.canvas.requestPointerLock();
    } catch {
      // A later click on the world retries; playing still works without look.
    }
  }

  /** Pack atlas, built once and reused. Null when the sheet is missing. */
  private async packAtlasForDisplay(): Promise<BuiltAtlas | null> {
    if (!this.packAtlas) this.packAtlas = await loadPackAtlas(this.handcraftedAtlas);
    return this.packAtlas;
  }

  /** Switch block art live. Every atlas shares the layout, so no remesh. */
  private async applyTexturePack(id: TexturePackId, persist = true): Promise<void> {
    const pack = id === 'pack' ? await this.packAtlasForDisplay() : null;
    const next = pack ?? this.handcraftedAtlas;
    this.texturePack = pack ? 'pack' : 'handcrafted';
    this.atlas = next;
    this.renderer.setAtlas(next);
    if (persist) saveTexturePackPreference(this.texturePack);
    this.syncHotbar();
    this.hud?.showNotice(`Texture pack: ${texturePackLabel(this.texturePack)}`);
  }

  private openSettings(): void {
    if (this.overlay) return;
    this.settingsFromPlay = this.sceneReady;
    this.keys.clear();
    this.mining = false;
    this.touchMining = false;
    this.placeQueued = false;
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.setMode('settings');

    let panel: SettingsPanel | null = null;
    panel = new SettingsPanel({
      quality: this.renderer.quality,
      shaderPack: this.renderer.shaderPack,
      antialias: this.state.settings.antialias ?? 'fxaa',
      ssao: this.state.settings.ssao ?? false,
      sensitivity: this.state.settings.sensitivity,
      fov: this.state.settings.fov,
      renderDistance: this.state.settings.renderDistance,
      masterVolume: this.state.settings.masterVolume ?? 0.8,
      musicVolume: this.state.settings.musicVolume ?? 0.55,
      sfxVolume: this.state.settings.sfxVolume ?? 0.85,
      qualityOptions: QUALITY_OPTIONS.map((option) => ({
        id: option.key,
        label: option.label,
        hint: option.hint,
      })),
      packOptions: SHADER_PACKS.map((pack) => ({
        id: pack.id,
        label: pack.label,
        hint: pack.hint,
      })),
      texturePack: this.texturePack,
      textureOptions: TEXTURE_PACK_OPTIONS.map((option) => ({
        id: option.id,
        label: option.label,
        hint: option.hint,
      })),
      onTexturePack: (id: TexturePackId) => {
        void this.applyTexturePack(id);
      },
      onQuality: (preset: QualityPreset) => {
        this.renderer.setQualityPreset(preset);
        const config = qualityConfig(preset);
        this.state.settings.quality = preset;
        this.state.settings.renderDistance = config.viewDistance;
        this.state.settings.ssao = config.ssao;
        this.renderer.setSSAO(config.ssao);
        panel?.setSSAO(config.ssao);
        this.manager?.setRenderDistance(config.viewDistance);
        this.hud?.showNotice(`Quality: ${config.label}`);
        this.persistSettings();
        this.events.emit(Events.QualityChanged, { preset });
      },
      onShaderPack: (pack: ShaderPackId) => {
        this.renderer.setShaderPack(pack);
        this.state.settings.shaderPack = pack;
        const name = SHADER_PACKS.find((entry) => entry.id === pack)?.label ?? 'Shader pack';
        this.hud?.showNotice(`Look: ${name}`);
        this.persistSettings();
        this.events.emit(Events.ShaderPackChanged, { pack });
      },
      onAntialias: (mode: AntialiasMode) => {
        this.state.settings.antialias = mode;
        this.renderer.setAntialias(mode);
        this.hud?.showNotice(`Antialias: ${mode.toUpperCase()}`);
        this.persistSettings();
      },
      onSSAO: (enabled: boolean) => {
        this.state.settings.ssao = enabled;
        this.renderer.setSSAO(enabled);
        this.hud?.showNotice(`SSAO ${enabled ? 'on' : 'off'}`);
        this.persistSettings();
      },
      onSensitivity: (value: number) => {
        this.state.settings.sensitivity = value;
        this.persistSettings();
      },
      onFov: (value: number) => {
        this.state.settings.fov = value;
        this.player?.setFov(value);
        this.persistSettings();
      },
      onRenderDistance: (value: number) => {
        this.state.settings.renderDistance = value;
        this.manager?.setRenderDistance(value);
        this.persistSettings();
      },
      onVolumes: (master: number, music: number, sfx: number) => {
        this.state.settings.masterVolume = master;
        this.state.settings.musicVolume = music;
        this.state.settings.sfxVolume = sfx;
        audio.setVolumes(master, music, sfx);
        this.persistSettings();
      },
      onReset: () => {
        this.state.settings = { ...DEFAULT_SETTINGS };
        this.renderer.setQualityPreset(DEFAULT_SETTINGS.quality);
        this.renderer.setShaderPack(DEFAULT_SETTINGS.shaderPack);
        this.renderer.setAntialias(DEFAULT_SETTINGS.antialias ?? 'fxaa');
        this.renderer.setSSAO(DEFAULT_SETTINGS.ssao ?? false);
        this.manager?.setRenderDistance(DEFAULT_SETTINGS.renderDistance);
        this.player?.setFov(DEFAULT_SETTINGS.fov);
        audio.setVolumes(
          DEFAULT_SETTINGS.masterVolume ?? 0.8,
          DEFAULT_SETTINGS.musicVolume ?? 0.55,
          DEFAULT_SETTINGS.sfxVolume ?? 0.85,
        );
        this.texturePack = DEFAULT_TEXTURE_PACK;
        void this.applyTexturePack(DEFAULT_TEXTURE_PACK);
        this.persistSettings();
        this.hud?.showNotice('Settings reset');
      },
      onQuit: this.settingsFromPlay
        ? () => {
            void this.saveNow();
            this.returnToMenu();
          }
        : undefined,
      onClose: () => {
        this.clearOverlay();
        if (this.settingsFromPlay) {
          this.setMode('playing');
          this.requestLock();
        } else {
          this.setMode('menu');
        }
      },
    });
    this.overlay = panel;
    this.uiRoot.append(panel.element);
  }

  private returnToMenu(): void {
    this.clearOverlay();
    this.inventory?.dispose();
    this.inventory = null;
    this.inventoryOpen = false;
    this.touch?.dispose();
    this.touch = null;
    this.hud?.dispose();
    this.hud = null;
    this.manager?.dispose();
    this.manager = null;
    this.player = null;
    this.interaction = null;
    this.mobs.clear();
    this.drops.clear();
    this.renderer.clearChunks();
    this.renderer.setMobs([]);
    this.renderer.setEntities([]);
    this.sceneReady = false;
    this.menuReady = false;
    this.showMenu();
    void this.prepareMenuWorld();
  }

  private openCredits(): void {
    if (this.overlay) return;
    this.setMode('credits');
    const panel = new CreditsPanel(() => {
      this.clearOverlay();
      this.setMode('menu');
    });
    this.overlay = panel;
    this.uiRoot.append(panel.element);
  }

  private clearOverlay(): void {
    this.overlay?.dispose();
    this.overlay = null;
  }

  private setMode(mode: GameMode): void {
    const previous = this.state.mode;
    if (previous === mode) return;
    this.state.mode = mode;
    this.events.emit(Events.ModeChanged, { previous, mode });
  }

  private showError(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    this.events.emit(Events.ErrorRaised, { message });
    this.uiRoot.querySelector('.vf-error')?.remove();
    const banner = document.createElement('div');
    banner.className = 'vf-error';
    banner.setAttribute('role', 'alert');
    banner.textContent = `The world stopped: ${message}`;
    this.uiRoot.append(banner);
  }

  private persistSettings(): void {
    saveSettings(this.state.settings);
  }

  private saveSoon(): void {
    if (!this.sceneReady) return;
    window.clearTimeout(this.saveHandle);
    this.saveHandle = window.setTimeout(() => {
      void this.saveNow();
    }, 1200);
  }

  private async saveNow(): Promise<void> {
    const manager = this.manager;
    const player = this.player;
    if (!manager || !player) return;
    const save: WorldSave = {
      version: SAVE_VERSION,
      seed: this.seed,
      player: {
        position: { ...player.position },
        yaw: player.yaw,
        pitch: player.pitch,
      },
      timeOfDay: this.timeOfDay,
      edits: manager.getEdits(),
      inventory: this.inventoryModel.toState(),
      settings: { ...this.state.settings },
      savedAt: Date.now(),
    };
    const result = await saveWorld(save);
    if (!result.ok) console.warn('VOXELFALL save failed:', result.reason);
  }

  private readonly onResize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.renderer.resize(width, height, window.devicePixelRatio);
    this.events.emit(Events.RendererResized, { width, height });
  };

  private readonly onContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };

  private readonly onCanvasClick = (): void => {
    if (this.state.mode !== 'playing' || this.inventoryOpen) return;
    if (!this.locked) this.requestLock();
  };

  private readonly onPointerLockChange = (): void => {
    this.locked = document.pointerLockElement === this.canvas;
    if (!this.locked) {
      this.mining = false;
      this.placeQueued = false;
      if (this.state.mode === 'playing' && !this.inventoryOpen) {
        this.hud?.showNotice('Paused · click the world to look around');
      }
    }
  };

  private readonly onMouseMove = (event: MouseEvent): void => {
    if (!this.locked || !this.player || this.state.mode !== 'playing' || this.inventoryOpen) return;
    const sensitivity = 0.0021 * this.state.settings.sensitivity;
    this.player.yaw -= event.movementX * sensitivity;
    this.player.pitch -= event.movementY * sensitivity;
    this.player.pitch = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, this.player.pitch));
  };

  private readonly onMouseDown = (event: MouseEvent): void => {
    if (this.state.mode !== 'playing') return;
    if (this.inventoryOpen) return;
    if (!this.locked) {
      if (event.target === this.canvas) this.requestLock();
      return;
    }
    if (event.button === 0) this.mining = true;
    if (event.button === 2) this.placeQueued = true;
  };

  private readonly onMouseUp = (event: MouseEvent): void => {
    if (event.button === 0) this.mining = false;
  };

  private readonly onWheel = (event: WheelEvent): void => {
    if (this.state.mode !== 'playing' || this.inventoryOpen) return;
    event.preventDefault();
    this.cycleSlot(event.deltaY > 0 ? 1 : -1);
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (this.state.mode !== 'playing') return;
    if (event.code === 'KeyE') {
      event.preventDefault();
      this.toggleInventory();
      return;
    }
    if (event.code === 'Escape') {
      if (this.inventoryOpen) {
        this.closeInventory();
        return;
      }
      event.preventDefault();
      this.openSettings();
      return;
    }
    if (event.code === 'KeyO') {
      event.preventDefault();
      this.openSettings();
      return;
    }
    if (this.inventoryOpen) return;

    if (event.code === 'Space') {
      if (!event.repeat) {
        const stamp = event.timeStamp;
        if (stamp - this.lastSpaceTap < 330) {
          this.lastSpaceTap = 0;
          const flying = this.player?.toggleFly() ?? false;
          this.hud?.showNotice(flying ? 'Creative flight on' : 'Creative flight off');
        } else {
          this.lastSpaceTap = stamp;
        }
        this.jumpBuffered = true;
      }
      event.preventDefault();
    }
    if (event.code === 'KeyT' && !event.repeat) this.cycleSlot(1);

    const slot = Number.parseInt(event.key, 10);
    if (slot >= 1 && slot <= 9) this.selectSlot(slot - 1);

    this.keys.add(event.code);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private readonly onBlur = (): void => {
    this.keys.clear();
    this.jumpBuffered = false;
    this.mining = false;
    this.touchMining = false;
    this.placeQueued = false;
  };

  private readonly onBeforeUnload = (): void => {
    void this.saveNow();
  };

  private readonly onVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') void this.saveNow();
  };

  private updateHud(force = false): void {
    if (!this.hud || !this.player) return;
    const info = this.renderer.info;
    this.state.stats = {
      fps: info.fps,
      frameMs: info.frameMs,
      triangles: info.triangles,
      drawCalls: info.drawCalls,
      chunksVisible: info.chunksVisible,
    };
    this.hud.setStats(this.state.stats);
    this.hud.setClock(this.timeOfDay);
    this.hud.setPosition(this.player.position, this.currentBiome);
    this.hud.setMode(this.player.flying, this.player.sneaking, this.player.inWater);
    this.hud.setHealth(this.health, this.maxHealth);
    if (force) this.hud.setSelected(this.inventoryModel.selected);

    this.state.player = {
      ...this.state.player,
      position: { ...this.player.position },
      yaw: this.player.yaw,
      pitch: this.player.pitch,
      onGround: this.player.onGround,
      flying: this.player.flying,
      sprinting: this.player.sprinting,
      sneaking: this.player.sneaking,
      inWater: this.player.inWater,
      selectedSlot: this.inventoryModel.selected,
    };
    this.state.timeOfDay = this.timeOfDay;
    this.state.inventory = this.inventoryModel.toState();
    this.state.health = this.health;
    this.state.maxHealth = this.maxHealth;
  }

  private readonly tick = (now: number): void => {
    if (this.disposed) return;

    const dt = Math.min(0.1, Math.max(0.0001, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    this.elapsed += dt;

    if (this.player && this.interaction) {
      this.playFrame(dt);
    } else {
      this.menuFrame(dt);
    }

    this.frameHandle = requestAnimationFrame(this.tick);
  };

  private menuFrame(dt: number): void {
    const angle = this.elapsed * 0.035;
    const center = this.menuCenter;
    const camera: CameraFrame = {
      position: {
        x: center.x + Math.cos(angle) * 30,
        y: center.y + 14,
        z: center.z + Math.sin(angle) * 30,
      },
      target: { x: center.x, y: center.y + 1, z: center.z },
      fov: 64,
      near: 0.1,
      far: 420,
    };
    if (this.menuReady && this.menuManager) {
      this.menuManager.update(center.x, center.z);
    }
    this.renderer.renderFrame({ dt, elapsed: this.elapsed, camera, timeOfDay: START_TIME_OF_DAY });
  }

  private playFrame(dt: number): void {
    const player = this.player;
    const interaction = this.interaction;
    const manager = this.manager;
    if (!player || !interaction || !manager) return;

    const active = this.state.mode === 'playing' && !this.inventoryOpen;
    const keyboard = active && this.locked;
    const pad = this.gamepad.update();
    if (pad.connected) {
      this.inputMode = 'gamepad';
      if (pad.inventory) this.toggleInventory();
      if (pad.settings) this.openSettings();
      if (pad.lookX !== 0 || pad.lookY !== 0) {
        const sensitivity = 2.2 * this.state.settings.sensitivity;
        player.yaw -= pad.lookX * dt * sensitivity;
        player.pitch = Math.max(
          -Math.PI / 2 + 0.01,
          Math.min(Math.PI / 2 - 0.01, player.pitch - pad.lookY * dt * sensitivity),
        );
      }
    }

    const touchForward = this.touchMove.y < -0.25;
    const touchBack = this.touchMove.y > 0.25;
    const touchLeft = this.touchMove.x < -0.25;
    const touchRight = this.touchMove.x > 0.25;
    const touchSprint = Math.hypot(this.touchMove.x, this.touchMove.y) > 0.86;
    const padForward = pad.moveY < -0.25;
    const padBack = pad.moveY > 0.25;
    const padLeft = pad.moveX < -0.25;
    const padRight = pad.moveX > 0.25;

    const input = {
      forward: (keyboard && this.keys.has('KeyW')) || touchForward || padForward,
      back: (keyboard && this.keys.has('KeyS')) || touchBack || padBack,
      left: (keyboard && this.keys.has('KeyA')) || touchLeft || padLeft,
      right: (keyboard && this.keys.has('KeyD')) || touchRight || padRight,
      jump: (keyboard && (this.keys.has('Space') || this.jumpBuffered)) || this.jumpBuffered || pad.jump,
      sprint:
        (keyboard && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'))) ||
        touchSprint ||
        Math.hypot(pad.moveX, pad.moveY) > 0.86,
      sneak: keyboard && (this.keys.has('ControlLeft') || this.keys.has('ControlRight')),
    };

    if (active) {
      player.update(dt, input);
      this.timeOfDay = (this.timeOfDay + dt / DAY_LENGTH_SECONDS) % 1;
    }
    this.jumpBuffered = false;

    manager.update(player.position.x, player.position.z);

    const eye = player.eyePosition();
    const direction = player.lookDirection();
    const bounds = player.aabb();
    const mining = active && (this.mining || this.touchMining || pad.mine);
    interaction.update(dt, eye, direction, mining);
    if ((this.placeQueued || pad.place) && active) {
      const stack = this.inventoryModel.selectedStack;
      const blockId = stack ? blockForItem(stack.itemId) : undefined;
      if (blockId !== undefined) interaction.place(blockId, bounds);
      this.placeQueued = false;
    }
    this.renderer.setBlockSelection(interaction.selection(bounds));

    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    if (mining && this.attackCooldown <= 0) {
      const hit = this.mobs.hit(eye, direction, 4.5);
      if (hit) {
        this.attackCooldown = 0.35;
        audio.mobHit();
        this.hud?.showNotice(hit.killed ? `Defeated ${hit.kind}` : `${hit.kind} · ${hit.health} HP`);
      }
    }

    if (mining && interaction.currentTarget) {
      const target = interaction.currentTarget.block;
      const definition = this.registry.get(manager.getBlock(target.x, target.y, target.z));
      if (definition) audio.mine(definition.sound);
    }

    const moved = Math.hypot(player.position.x - this.lastPosition.x, player.position.z - this.lastPosition.z);
    this.footstepDistance += moved;
    this.lastPosition = { ...player.position };
    if (player.onGround && this.footstepDistance > 1.7) {
      this.footstepDistance = 0;
      const below = this.registry.get(manager.getBlock(Math.floor(player.position.x), Math.floor(player.position.y - 0.2), Math.floor(player.position.z)));
      audio.footstep(below?.sound ?? 'soft');
    }
    if (player.inWater && !this.wasInWater) audio.splash();
    this.wasInWater = player.inWater;

    this.mobs.update(dt, player.position, this.timeOfDay, this.currentBiome, manager);
    this.renderer.setMobs(this.mobs.getRenderStates());
    const damage = this.mobs.consumePlayerDamage();
    if (damage > 0) {
      this.health = Math.max(0, this.health - damage);
      audio.hurt();
      this.hud?.setHealth(this.health, this.maxHealth);
      this.hud?.showNotice(`Shade hit you · ${this.health} HP`);
      if (this.health <= 0) {
        this.health = this.maxHealth;
        player.respawn(this.spawnPoint, this.spawnPoint.yaw);
        this.hud?.showNotice('You wake at the village edge');
      }
    }

    const picked = this.drops.update(dt, player.position, manager, this.inventoryModel);
    if (picked > 0) {
      audio.uiClick();
      this.syncHotbar();
      this.hud?.showNotice(`Picked up ${picked} item${picked === 1 ? '' : 's'}`);
    }
    this.renderer.setEntities(this.drops.getRenderStates());

    this.biomeTimer += dt;
    if (this.biomeTimer >= 0.4) {
      this.biomeTimer = 0;
      this.currentBiome = biomeAt(this.seed, Math.floor(player.position.x), Math.floor(player.position.z));
    }

    this.ambientTimer += dt;
    if (this.ambientTimer >= 0.5) {
      this.ambientTimer = 0;
      audio.setAmbient(this.currentBiome as AmbientScene, this.timeOfDay, player.inWater);
    }

    this.saveTimer += dt;
    if (this.saveTimer >= 30) {
      this.saveTimer = 0;
      void this.saveNow();
    }

    this.renderer.renderFrame({
      dt,
      elapsed: this.elapsed,
      camera: player.camera(),
      timeOfDay: this.timeOfDay,
      underwater: player.inWater,
      cherryBlossom: this.currentBiome === 'cherry',
    });

    this.statsTimer += dt;
    if (this.statsTimer >= 0.25) {
      this.statsTimer = 0;
      this.updateHud();
    }
  }
}
