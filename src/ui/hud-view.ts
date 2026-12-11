import type { BlockRegistry, BlockId, ItemId, ItemStack, SessionStats, ToolKind, Vec3 } from '../contracts';
import type { BuiltAtlas } from '../art/atlas';
import { itemName, type InventoryModel } from '../game/items';
import { createIconFactory } from './item-icon';
import { HotbarView } from './hotbar-view';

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
  private readonly hotbar: HotbarView;
  private readonly fpsElement: HTMLElement;
  private readonly triangleElement: HTMLElement;
  private readonly chunkElement: HTMLElement;
  private readonly seedElement: HTMLElement;
  private readonly clockElement: HTMLElement;
  private readonly positionElement: HTMLElement;
  private readonly biomeElement: HTMLElement;
  private readonly weatherElement: HTMLElement;
  private readonly toolElement: HTMLElement;
  private readonly modeElement: HTMLElement;
  private readonly noticeElement: HTMLElement;
  private readonly healthElement: HTMLElement;
  private readonly heldElement: HTMLDivElement;
  private readonly heldImage: HTMLImageElement;
  private readonly iconFor: (itemId: ItemId) => string;
  private selected = 0;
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
        <div><span>WEATHER</span><b data-weather>CLEAR</b></div>
        <div><span>TOOL</span><b data-tool>HAND</b></div>
        <div><span>MODE</span><b data-mode>WALK</b></div>
        <div><span>HP</span><b data-health>20</b></div>
      </div>
      <div class="vf-crosshair" aria-hidden="true"></div>
      <div class="vf-hud__held" data-held hidden><img alt="" draggable="false" /></div>
      <div class="vf-hud__notice" role="status" aria-live="polite"></div>
      <div data-hotbar></div>
      <p class="vf-hud__hint">WASD move · Shift sprint · Ctrl sneak · double-Space fly<br />LMB mine · RMB place · T next slot · E inventory · M mute · O graphics · wheel hotbar</p>
    `;

    const hotbarHost = element.querySelector<HTMLElement>('[data-hotbar]');
    const fps = element.querySelector<HTMLElement>('[data-fps]');
    const triangles = element.querySelector<HTMLElement>('[data-tris]');
    const chunks = element.querySelector<HTMLElement>('[data-chunks]');
    const seed = element.querySelector<HTMLElement>('[data-seed]');
    const clock = element.querySelector<HTMLElement>('[data-clock]');
    const position = element.querySelector<HTMLElement>('[data-pos]');
    const biome = element.querySelector<HTMLElement>('[data-biome]');
    const weather = element.querySelector<HTMLElement>('[data-weather]');
    const tool = element.querySelector<HTMLElement>('[data-tool]');
    const mode = element.querySelector<HTMLElement>('[data-mode]');
    const health = element.querySelector<HTMLElement>('[data-health]');
    const notice = element.querySelector<HTMLElement>('.vf-hud__notice');
    const held = element.querySelector<HTMLDivElement>('[data-held]');
    const heldImage = held?.querySelector('img') ?? null;
    if (!hotbarHost || !fps || !triangles || !chunks || !seed || !clock || !position || !biome || !weather || !tool || !mode || !health || !notice || !held || !heldImage) {
      throw new Error('HUD markup is incomplete.');
    }

    this.element = element;
    this.hotbar = new HotbarView({
      atlas: options.atlas,
      registry: options.registry,
      onSelect: options.onSelect,
    });
    hotbarHost.append(this.hotbar.element);
    this.fpsElement = fps;
    this.triangleElement = triangles;
    this.chunkElement = chunks;
    this.seedElement = seed;
    this.clockElement = clock;
    this.positionElement = position;
    this.biomeElement = biome;
    this.weatherElement = weather;
    this.toolElement = tool;
    this.modeElement = mode;
    this.healthElement = health;
    this.heldElement = held;
    this.heldImage = heldImage;
    this.iconFor = createIconFactory(options.atlas, options.registry);
    this.noticeElement = notice;
    this.seedElement.textContent = `SEED ${options.seed}`;
    if (options.inventory) this.hotbar.setItems(options.inventory.slots.slice(0, 9), 0);
  }

  setStats(stats: SessionStats): void {
    this.fpsElement.textContent = String(Math.round(stats.fps));
    this.triangleElement.textContent =
      stats.triangles >= 1000 ? `${Math.round(stats.triangles / 1000)}k` : String(stats.triangles);
    this.chunkElement.textContent = String(stats.chunksVisible);
  }

  setSelected(slot: number): void {
    this.selected = slot;
    this.hotbar.setSelected(slot);
  }

  setItems(items: readonly (ItemStack | null)[]): void {
    this.hotbar.setItems(items, this.selected);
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

  /** One short word for the weather line: CLEAR, CLOUDY, RAIN or STORM. */
  setWeather(label: string): void {
    this.weatherElement.textContent = label.toUpperCase();
  }

  setTool(tool: ToolKind): void {
    this.toolElement.textContent = toolLabel(tool);
  }

  /** Show the held item's icon in the hand at the bottom right. */
  setHeld(itemId: ItemId | null): void {
    if (!itemId) {
      this.heldElement.hidden = true;
      return;
    }
    this.heldElement.hidden = false;
    this.heldImage.src = this.iconFor(itemId);
    this.heldElement.title = itemName(itemId);
  }

  setMode(flying: boolean, sneaking: boolean, inWater: boolean): void {
    this.modeElement.textContent = flying ? 'FLY' : inWater ? 'SWIM' : sneaking ? 'SNEAK' : 'WALK';
  }

  showNotice(text: string, milliseconds = 2400): void {
    this.noticeElement.textContent = text;
    this.noticeElement.classList.add('is-visible');
    window.clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => {
      this.noticeElement.classList.remove('is-visible');
    }, milliseconds);
  }

  dispose(): void {
    window.clearTimeout(this.noticeTimer);
    this.element.remove();
  }

}
