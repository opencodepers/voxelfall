/**
 * Frame loop: the per-frame update and draw order.
 */

import { audio, type AmbientScene } from '../audio/audio';
import { biomeAt } from '../world/worldgen';
import { blockForItem } from '../game/items';
import { DAY_LENGTH_SECONDS } from './app-core';
import { applyWeatherPass } from '../render/weather-pass';
import { FrameHud } from './frame-hud';
import { captureFlags, fireSpot, updateLife } from './frame-life';

export abstract class FrameLoop extends FrameHud {
  private wasGrounded = true;
  protected readonly stepFrame = (now: number): void => {
    if (this.disposed) return;

    // While a ring builds, the loader owns the main thread: no 3D draw, no life
    // update, no uploads and no debug draw. Only the DOM loading page paints.
    if (this.state.mode === 'loading') {
      this.lastFrame = now;
      this.frameHandle = requestAnimationFrame(this.stepFrame);
      return;
    }

    const dt = Math.min(0.1, Math.max(0.0001, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    this.elapsed += dt;

    this.syncStreamRadius();

    if (this.qualityLock) {
      if (!this.qualityLockApplied && this.player) {
        this.qualityLockApplied = true;
        this.applyAutoQuality(this.qualityLock);
      }
    } else {
      const step = this.autoQuality.frame(dt * 1000, now);
      if (step) this.applyAutoQuality(step);
    }

    if (this.player && this.interaction) {
      this.playFrame(dt);
    } else {
      this.menuFrame(dt);
    }

    this.frameHandle = requestAnimationFrame(this.stepFrame);
  };

  protected playFrame(dt: number): void {
    const player = this.player;
    const interaction = this.interaction;
    const manager = this.manager;
    if (!player || !interaction || !manager) return;

    if (this.state.mode === 'paused') {
      // Pause freezes the world: no time, life, mining, save clock or streaming.
      this.renderer.renderFrame({
        dt: 0,
        elapsed: this.elapsed,
        camera: player.camera(),
        timeOfDay: this.timeOfDay,
        underwater: false,
        cherryBlossom: this.currentBiome === 'cherry',
      });
      this.canvas.style.transform = '';
      return;
    }

    // A panel freezes the walk, the clock and the mining, like the inventory.
    const active = this.state.mode === 'playing' && !this.inventoryOpen && !this.panelOpen;
    audio.beginFrame();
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

    const fallSpeed = player.velocity.y;
    if (active) {
      player.update(dt, input);
      this.timeOfDay = (this.timeOfDay + dt / DAY_LENGTH_SECONDS) % 1;
    }
    this.jumpBuffered = false;
    audio.setWindHeight(player.position.y);
    if (player.onGround && !this.wasGrounded && fallSpeed < -8) {
      audio.landThud(Math.min(1, (-fallSpeed - 6) / 14));
    }
    this.wasGrounded = player.onGround;
    manager.update(player.position.x, player.position.z);

    const eye = player.eyePosition();
    const eyeLiquid = this.registry.get(manager.getBlock(Math.floor(eye.x), Math.floor(eye.y), Math.floor(eye.z)))?.liquid;
    const direction = player.lookDirection();
    const bounds = player.aabb();
    const mining = active && (this.mining || this.touchMining || pad.mine);
    interaction.update(dt, eye, direction, mining);
    if ((this.placeQueued || pad.place) && active) {
      const target = interaction.currentTarget?.block;
      const targetDefinition = target
        ? this.registry.get(manager.getBlock(target.x, target.y, target.z))
        : undefined;
      if (targetDefinition?.name === 'crafting_table') {
        this.openCraftingTable();
      } else {
        const stack = this.inventoryModel.selectedStack;
        const blockId = stack ? blockForItem(stack.itemId) : undefined;
        if (blockId !== undefined) interaction.place(blockId, bounds);
      }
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
    this.renderer.setMobs(updateLife(this.mobs, this.animals, this.particles, player, dt, this.timeOfDay, this.currentBiome, manager, this.spawnPoint));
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
    // The flame plume follows the same ember block the life frame found.
    this.renderer.setFlamePlume(captureFlags.hideFireSprites ? null : fireSpot());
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
    if (this.saveTimer >= 60) {
      this.saveTimer = 0;
      void this.saveNow();
    }

    // Weather first: the pass sets the wind, wet and gloom uniforms on the
    // live materials, then the frame is drawn with them.
    applyWeatherPass(this.renderer);
    this.renderer.renderFrame({
      dt,
      elapsed: this.elapsed,
      camera: player.camera(),
      timeOfDay: this.timeOfDay,
      underwater: Boolean(eyeLiquid),
      cherryBlossom: this.currentBiome === 'cherry',
    });
    this.canvas.style.transform = player.feel.roll === 0 ? '' : `rotate(${player.feel.roll}rad) scale(1.02)`;
    this.statsTimer += dt;
    if (this.statsTimer >= 0.25) {
      this.statsTimer = 0;
      this.updateHud();
    }
  }
}
