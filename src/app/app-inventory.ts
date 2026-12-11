/**
 * App inventory layer: hotbar, inventory screen and touch controls.
 */

import { Events, type ToolKind } from '../contracts';
import { audio } from '../audio/audio';
import { createIconFactory } from '../ui/item-icon';
import { itemName, toolForItem } from '../game/items';
import { profileFor, type ToolProfile } from '../game/tools';
import type { GridSize } from '../game/crafting-grid';
import { InventoryView } from '../ui/inventory-view';
import { TouchControls } from '../input/touch-controls';
import { AppInput } from './app-input';

export abstract class AppInventory extends AppInput {
  protected inventorySize: GridSize = 2;
  protected readonly hotbarIconFor = createIconFactory(this.atlasView, this.registry);

  protected createTouchControls(): void {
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
      onHotbar: (slot) => this.selectSlot(slot),
    });
    this.syncTouchVisible();
  }

  protected touchWanted(): boolean {
    return this.touchPreference() ?? this.inputMode === 'touch';
  }

  protected syncTouchVisible(): void {
    const on = this.sceneReady && this.state.mode === 'playing' && !this.inventoryOpen && this.touchWanted();
    this.touch?.setVisible(on);
    this.hud?.element.classList.toggle('vf-hud--touch', on);
  }

  protected currentTool(): ToolKind {
    const stack = this.inventoryModel.selectedStack;
    if (!stack) return 'none';
    const tool = toolForItem(stack.itemId);
    if (!tool) return 'none';
    return tool.kind === 'blade' ? 'blade' : tool.kind;
  }

  /** Tier and kind of the held tool, or null for a bare hand or a plain block. */
  protected currentProfile(): ToolProfile | null {
    return profileFor(this.inventoryModel.selectedStack?.itemId);
  }

  protected applyTool(): void {
    if (!this.interaction) return;
    const tool = this.currentTool();
    const profile = this.currentProfile();
    this.interaction.tool = tool === 'pick' || tool === 'axe' || tool === 'shovel' || tool === 'shears' ? tool : 'hand';
    this.interaction.tier = profile?.tier ?? 0;
    this.state.tool = tool;
    this.hud?.setTool(tool);
    this.hud?.setHeld(this.inventoryModel.selectedStack?.itemId ?? null);
  }

  protected syncHotbar(): void {
    this.state.inventory = this.inventoryModel.toState();
    this.state.player.selectedSlot = this.inventoryModel.selected;
    this.hud?.setItems(this.inventoryModel.slots.slice(0, 9));
    this.hud?.setSelected(this.inventoryModel.selected);
    this.touch?.setHotbar(
      this.inventoryModel.slots.slice(0, 9).map((stack) =>
        stack
          ? { src: this.hotbarIconFor(stack.itemId), label: itemName(stack.itemId) }
          : null,
      ),
      this.inventoryModel.selected,
    );
    this.applyTool();
  }

  protected selectSlot(slot: number): void {
    if (slot < 0 || slot >= 9) return;
    this.inventoryModel.setSelected(slot);
    this.syncHotbar();
    const stack = this.inventoryModel.selectedStack;
    this.hud?.showNotice(stack ? itemName(stack.itemId) : 'Empty slot', 2000);
    this.events.emit(Events.HotbarSlotChanged, { slot, blockId: 0 });
  }

  protected cycleSlot(direction: number): void {
    const next = (this.inventoryModel.selected + direction + 9) % 9;
    this.selectSlot(next);
  }

  protected toggleInventory(): void {
    if (this.inventoryOpen) {
      this.closeInventory();
      return;
    }
    this.openInventory(2);
  }

  /** Open the 3x3 screen from a placed crafting table. */
  protected openCraftingTable(): void {
    if (this.inventoryOpen) return;
    this.openInventory(3);
    this.hud?.showNotice('Crafting table · 3×3');
  }

  protected openInventory(size: GridSize): void {
    if (this.inventoryOpen) this.closeInventory();
    this.inventorySize = size;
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
      size,
      onChange: () => {
        this.syncHotbar();
        this.saveSoon();
      },
      onMessage: (text) => this.hud?.showNotice(text),
      onSound: (kind) => (kind === 'chime' ? audio.chime() : audio.uiClick()),
      onClose: () => this.closeInventory(),
    });
    this.uiRoot.append(this.inventory.element);
  }

  protected closeInventory(): void {
    this.inventory?.returnCrafting();
    this.inventory?.dispose();
    this.inventory = null;
    this.inventoryOpen = false;
    this.state.inventoryOpen = false;
    this.syncHotbar();
    this.requestLock();
  }
}
