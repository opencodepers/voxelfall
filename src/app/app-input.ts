/**
 * App input layer: window, pointer and keyboard wiring.
 */

import { Events } from '../contracts';
import { audio } from '../audio/audio';
import { AppPersist } from './app-persist';

export abstract class AppInput extends AppPersist {
  protected sprintLatch = false;
  private lastForwardTap = 0;

  protected readonly onResize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.renderer.resize(width, height, window.devicePixelRatio);
    this.events.emit(Events.RendererResized, { width, height });
  };

  protected readonly onContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };

  protected readonly onCanvasClick = (): void => {
    if (this.state.mode !== 'playing' || this.inventoryOpen) return;
    if (!this.locked) this.requestLock();
  };

  protected readonly onPointerLockChange = (): void => {
    this.locked = document.pointerLockElement === this.canvas;
    if (!this.locked) {
      this.mining = false;
      this.placeQueued = false;
      if (this.state.mode === 'playing' && !this.inventoryOpen) {
        this.hud?.showNotice('Paused · click the world to look around');
      }
    }
  };

  protected readonly onMouseMove = (event: MouseEvent): void => {
    if (!this.locked || !this.player || this.state.mode !== 'playing' || this.inventoryOpen) return;
    // A panel holds the camera still, so the mouse cannot turn it.
    if (this.panelOpen) return;
    const sensitivity = 0.0021 * this.state.settings.sensitivity;
    this.player.yaw -= event.movementX * sensitivity;
    this.player.pitch -= event.movementY * sensitivity;
    this.player.pitch = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, this.player.pitch));
  };

  protected readonly onMouseDown = (event: MouseEvent): void => {
    if (this.state.mode !== 'playing') return;
    if (this.inventoryOpen || this.panelOpen) return;
    if (!this.locked) {
      if (event.target === this.canvas) this.requestLock();
      return;
    }
    if (event.button === 0) this.mining = true;
    if (event.button === 2) this.placeQueued = true;
  };

  protected readonly onMouseUp = (event: MouseEvent): void => {
    if (event.button === 0) this.mining = false;
  };

  protected readonly onWheel = (event: WheelEvent): void => {
    if (this.state.mode !== 'playing' || this.inventoryOpen || this.panelOpen) return;
    event.preventDefault();
    this.cycleSlot(event.deltaY > 0 ? 1 : -1);
  };

  protected readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'F3') {
      event.preventDefault();
      this.toggleDebugOverlay();
      return;
    }
    if (event.code === 'Escape' && this.state.mode === 'paused') {
      event.preventDefault();
      this.resumeGame();
      return;
    }
    if (this.state.mode !== 'playing') return;
    if (event.code === 'KeyM' && !event.repeat) {
      const muted = !(this.state.settings.masterMuted ?? false);
      this.state.settings.masterMuted = muted;
      audio.setMuted(muted);
      this.persistSettings();
      this.hud?.showNotice(muted ? 'Sound muted' : 'Sound on');
      return;
    }
    if (event.code === 'KeyE') {
      event.preventDefault();
      // Talk to a villager, open a chest, or open the inventory.
      this.tryInteract();
      return;
    }
    if (event.code === 'Escape') {
      if (this.panelOpen) {
        this.closePanel();
        return;
      }
      if (this.inventoryOpen) {
        this.closeInventory();
        return;
      }
      event.preventDefault();
      this.openPause();
      return;
    }
    if (event.code === 'KeyO') {
      event.preventDefault();
      this.openSettings();
      return;
    }
    if (this.inventoryOpen || this.panelOpen) return;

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

    if (event.code === 'KeyW' && !event.repeat) {
      if (event.timeStamp - this.lastForwardTap < 300) this.sprintLatch = true;
      this.lastForwardTap = event.timeStamp;
    }

    this.keys.add(event.code);
  };

  protected readonly onKeyUp = (event: KeyboardEvent): void => {
    if (event.code === 'KeyW') this.sprintLatch = false;
    this.keys.delete(event.code);
  };

  protected readonly onBlur = (): void => {
    this.keys.clear();
    this.sprintLatch = false;
    this.jumpBuffered = false;
    this.mining = false;
    this.touchMining = false;
    this.placeQueued = false;
  };

  protected readonly onBeforeUnload = (): void => {
    void this.saveNow();
  };

  protected readonly onVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') void this.saveNow();
  };
}
