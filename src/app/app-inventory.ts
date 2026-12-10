/**
 * App inventory layer: hotbar, inventory screen and touch controls.
 */

import { Events, type ToolKind } from '../contracts';
import { audio } from '../audio/audio';
import { itemName, recipeById, toolForItem } from '../game/items';
import { InventoryView } from '../ui/inventory-view';
import { TouchControls } from '../input/touch-controls';
import { AppInput } from './app-input';

export abstract class AppInventory extends AppInput {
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
    });
    this.touch.setVisible(this.inputMode === 'touch');
  }

  protected currentTool(): ToolKind {
    const stack = this.inventoryModel.selectedStack;
    if (!stack) return 'none';
    const tool = toolForItem(stack.itemId);
    if (!tool) return 'none';
    return tool.kind === 'blade' ? 'blade' : tool.kind;
  }

  protected applyTool(): void {
    if (!this.interaction) return;
    const tool = this.currentTool();
    this.interaction.tool = tool === 'pick' || tool === 'axe' || tool === 'shovel' || tool === 'shears' ? tool : 'hand';
    this.state.tool = tool;
    this.hud?.setTool(tool);
  }

  protected syncHotbar(): void {
    this.state.inventory = this.inventoryModel.toState();
    this.state.player.selectedSlot = this.inventoryModel.selected;
    this.hud?.setItems(this.inventoryModel.slots.slice(0, 9));
    this.hud?.setSelected(this.inventoryModel.selected);
    this.applyTool();
  }

  protected selectSlot(slot: number): void {
    if (slot < 0 || slot >= 9) return;
    this.inventoryModel.setSelected(slot);
    this.syncHotbar();
    const stack = this.inventoryModel.selectedStack;
    this.hud?.showNotice(stack ? itemName(stack.itemId) : 'Empty slot');
    this.events.emit(Events.HotbarSlotChanged, { slot, blockId: 0 });
  }

  protected cycleSlot(direction: number): void {
    const next = (this.inventoryModel.selected + direction + 9) % 9;
    this.selectSlot(next);
  }

  protected toggleInventory(): void {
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

  protected closeInventory(): void {
    this.inventory?.dispose();
    this.inventory = null;
    this.inventoryOpen = false;
    this.state.inventoryOpen = false;
    this.syncHotbar();
    this.requestLock();
  }
}
