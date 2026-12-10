import type { BlockRegistry, BlockId, ItemStack, SessionStats, ToolKind, Vec3 } from '../contracts';
import type { BuiltAtlas } from '../art/atlas';
import { getItem, type InventoryModel } from '../game/items';
import { createIconFactory } from './inventory-view';

export interface HudViewOptions {
  atlas: BuiltAtlas;
  registry: BlockRegistry;
  hotbar: readonly BlockId[];
  seed: number;
  inventory?: InventoryModel;
  onSelect(slot: number): void;
}

function formatClock(timeOfDay: number): string {
  const totalMinutes = Math.floor(((timeOfDay % 1) + 1) % 1 * 24 * 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function toolLabel(tool: ToolKind): string {
  switch (tool) {
    case 'pick':
      return 'PICK';
    case 'axe':
      return 'AXE';
    case 'shovel':
      return 'SHOVEL';
    case 'shears':
      return 'SHEARS';
    case 'blade':
      return 'BLADE';
    default:
      return 'HAND';
  }
}

export class HudView {
  readonly element: HTMLDivElement;
  private readonly atlas: BuiltAtlas;
  private readonly registry: BlockRegistry;
  private readonly onSelect: (slot: number) => void;
  private readonly hotbarElement: HTMLElement;
  private readonly fpsElement: HTMLElement;
  private readonly triangleElement: HTMLElement;
  private readonly chunkElement: HTMLElement;
  private readonly seedElement: HTMLElement;
  private readonly clockElement: HTMLElement;
  private readonly positionElement: HTMLElement;
  private readonly biomeElement: HTMLElement;
  private readonly toolElement: HTMLElement;
  private readonly modeElement: HTMLElement;
  private readonly noticeElement: HTMLElement;
  private readonly healthElement: HTMLElement;
  private readonly iconFor: (itemId: string) => string;
  private slots: HTMLButtonElement[] = [];
  private blockIds: readonly BlockId[];
  private items: readonly (ItemStack | null)[] | null = null;
  private noticeTimer = 0;

  constructor(options: HudViewOptions) {
    const element = document.createElement('div');
    element.className = 'vf-hud';
    element.innerHTML = `
      <div class="vf-hud__stats" aria-label="Performance">
        <span><b data-fps>0</b> FPS</span>
        <span><b data-tris>0</b> TRIS</span>
        <span><b data-chunks>0</b> CHUNKS</span>
        <span data-seed>SEED</span>
      </div>
      <div class="vf-hud__info" aria-label="World state">
        <div><span>TIME</span><b data-clock>06:00</b></div>
        <div><span>POS</span><b data-pos>0 · 0 · 0</b></div>
        <div><span>BIOME</span><b data-biome>MEADOW</b></div>
        <div><span>TOOL</span><b data-tool>HAND</b></div>
        <div><span>MODE</span><b data-mode>WALK</b></div>
        <div><span>HP</span><b data-health>20</b></div>
      </div>
      <div class="vf-crosshair" aria-hidden="true"></div>
      <div class="vf-hud__notice" role="status" aria-live="polite"></div>
      <div class="vf-hotbar" role="toolbar" aria-label="Hotbar"></div>
      <p class="vf-hud__hint">WASD move · Shift sprint · Ctrl sneak · double-Space fly<br />LMB mine · RMB place · T next slot · E inventory · O graphics · wheel hotbar</p>
    `;

    const hotbar = element.querySelector<HTMLElement>('.vf-hotbar');
    const fps = element.querySelector<HTMLElement>('[data-fps]');
    const triangles = element.querySelector<HTMLElement>('[data-tris]');
    const chunks = element.querySelector<HTMLElement>('[data-chunks]');
    const seed = element.querySelector<HTMLElement>('[data-seed]');
    const clock = element.querySelector<HTMLElement>('[data-clock]');
    const position = element.querySelector<HTMLElement>('[data-pos]');
    const biome = element.querySelector<HTMLElement>('[data-biome]');
    const tool = element.querySelector<HTMLElement>('[data-tool]');
    const mode = element.querySelector<HTMLElement>('[data-mode]');
    const health = element.querySelector<HTMLElement>('[data-health]');
    const notice = element.querySelector<HTMLElement>('.vf-hud__notice');
    if (!hotbar || !fps || !triangles || !chunks || !seed || !clock || !position || !biome || !tool || !mode || !health || !notice) {
      throw new Error('HUD markup is incomplete.');
    }

    this.element = element;
    this.atlas = options.atlas;
    this.registry = options.registry;
    this.onSelect = options.onSelect;
    this.hotbarElement = hotbar;
    this.fpsElement = fps;
    this.triangleElement = triangles;
    this.chunkElement = chunks;
    this.seedElement = seed;
    this.clockElement = clock;
    this.positionElement = position;
    this.biomeElement = biome;
    this.toolElement = tool;
    this.modeElement = mode;
    this.healthElement = health;
    this.noticeElement = notice;
    this.iconFor = createIconFactory(options.atlas, options.registry);
    this.blockIds = [...options.hotbar];
    if (options.inventory) this.items = options.inventory.slots.slice(0, 9);
    this.seedElement.textContent = `SEED ${options.seed}`;
    this.buildSlots();
    this.setSelected(0);
  }

  setStats(stats: SessionStats): void {
    this.fpsElement.textContent = String(Math.round(stats.fps));
    this.triangleElement.textContent =
      stats.triangles >= 1000 ? `${Math.round(stats.triangles / 1000)}k` : String(stats.triangles);
    this.chunkElement.textContent = String(stats.chunksVisible);
  }

  setSelected(slot: number): void {
    this.slots.forEach((button, index) => {
      button.classList.toggle('is-selected', index === slot);
    });
  }

  setHotbar(blockIds: readonly BlockId[]): void {
    this.blockIds = [...blockIds];
    this.items = null;
    this.buildSlots();
  }

  setItems(items: readonly (ItemStack | null)[]): void {
    this.items = items.slice(0, 9);
    this.buildSlots();
  }

  setHealth(health: number, maxHealth: number): void {
    this.healthElement.textContent = `${Math.max(0, Math.ceil(health))}/${Math.max(1, Math.ceil(maxHealth))}`;
  }

  setClock(timeOfDay: number): void {
    this.clockElement.textContent = formatClock(timeOfDay);
  }

  setPosition(position: Vec3, biome: string): void {
    this.positionElement.textContent = `${Math.floor(position.x)} · ${Math.floor(position.y)} · ${Math.floor(position.z)}`;
    this.biomeElement.textContent = biome.toUpperCase();
  }

  setTool(tool: ToolKind): void {
    this.toolElement.textContent = toolLabel(tool);
  }

  setMode(flying: boolean, sneaking: boolean, inWater: boolean): void {
    this.modeElement.textContent = flying ? 'FLY' : inWater ? 'SWIM' : sneaking ? 'SNEAK' : 'WALK';
  }

  showNotice(text: string): void {
    this.noticeElement.textContent = text;
    this.noticeElement.classList.add('is-visible');
    window.clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => {
      this.noticeElement.classList.remove('is-visible');
    }, 2400);
  }

  dispose(): void {
    window.clearTimeout(this.noticeTimer);
    this.element.remove();
  }

  private buildSlots(): void {
    this.hotbarElement.replaceChildren();
    this.slots = [];
    for (let slot = 0; slot < 9; slot += 1) {
      const stack = this.items ? this.items[slot] ?? null : null;
      const blockId = this.blockIds[slot];
      const definition = blockId !== undefined ? this.registry.get(blockId) : undefined;
      const item = stack ? getItem(stack.itemId) : undefined;
      const label = item?.displayName ?? definition?.displayName ?? 'Empty';
      const iconSource = stack
        ? this.iconFor(stack.itemId)
        : definition
          ? this.atlas.previewUrl(definition.textures.south, 4)
          : '';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'vf-slot';
      button.dataset['slot'] = String(slot);
      button.setAttribute('aria-label', `${label} (slot ${slot + 1})`);
      button.title = label;
      button.innerHTML = `
        <span class="vf-slot__key">${slot + 1}</span>
        ${iconSource ? `<img class="vf-slot__icon" src="${iconSource}" alt="" draggable="false" />` : ''}
        ${stack && stack.count > 1 ? `<span class="vf-slot__count">${stack.count}</span>` : ''}
      `;
      button.addEventListener('click', () => this.onSelect(slot));
      this.hotbarElement.append(button);
      this.slots.push(button);
    }
  }
}
