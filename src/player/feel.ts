/**
 * Player feel: view bob, roll, landing dip, footstep dust, water splashes and
 * the hand swing. Physics stays in `player.ts`; this only reads its state.
 */

import type { MobKind, MobRenderState } from '../contracts';
import type { ParticlePool } from '../game/particles';
import { BlockIds } from '../world/blocks';
import type { Player } from './player';

export interface FeelView {
  bob: number;
  sway: number;
  roll: number;
  dip: number;
}

const SWING_TIME = 0.28;

export class PlayerFeel {
  private phase = 0;
  private bobValue = 0;
  private swayValue = 0;
  private rollValue = 0;
  private dipValue = 0;
  private swing = 0;
  private wasOnGround = true;
  private wasInWater = false;
  private fallSpeed = 0;
  private stepTimer = 0;

  get roll(): number {
    return this.rollValue;
  }

  update(
    dt: number,
    player: Player,
    world: { getBlock(x: number, y: number, z: number): number },
    particles: ParticlePool,
  ): void {
    const speed = Math.hypot(player.velocity.x, player.velocity.z);
    const moving = player.onGround && !player.flying && speed > 0.4;
    if (moving) {
      this.phase += dt * (player.sprinting ? 13 : 9);
      const scale = Math.min(1, speed / 4.5);
      this.bobValue = Math.sin(this.phase) * 0.045 * scale;
      this.swayValue = Math.cos(this.phase * 0.5) * 0.025 * scale;
      this.rollValue = Math.sin(this.phase * 0.5) * 0.006 * scale;
    } else {
      this.bobValue = 0;
      this.swayValue = 0;
      this.rollValue = 0;
    }

    this.dipValue = Math.max(0, this.dipValue - dt * 0.9);

    if (!player.onGround) this.fallSpeed = Math.max(this.fallSpeed, -player.velocity.y);
    if (!this.wasOnGround && player.onGround) {
      if (this.fallSpeed > 7) {
        this.dipValue = Math.min(0.18, 0.05 + this.fallSpeed * 0.008);
        const eye = player.eyePosition();
        const forward = player.lookDirection();
        particles.dust(
          'block:sand',
          {
            x: eye.x + forward.x * 1.2,
            y: eye.y - 0.9 + forward.y * 1.2,
            z: eye.z + forward.z * 1.2,
          },
          10,
        );
      }
      this.fallSpeed = 0;
    }

    if (player.inWater !== this.wasInWater) {
      const eye = player.eyePosition();
      const forward = player.lookDirection();
      particles.splash({
        x: eye.x + forward.x * 1.2,
        y: eye.y - 0.8 + forward.y * 1.2,
        z: eye.z + forward.z * 1.2,
      });
      this.wasInWater = player.inWater;
    }

    if (moving && speed > 1) {
      this.stepTimer += dt;
      if (this.stepTimer >= 0.45) {
        this.stepTimer = 0;
        const ground = world.getBlock(
          Math.floor(player.position.x),
          Math.floor(player.position.y - 0.2),
          Math.floor(player.position.z),
        );
        if (ground === BlockIds.meadow || ground === BlockIds.dune) {
          particles.dust(
            'block:sand',
            { x: player.position.x, y: player.position.y + 0.05, z: player.position.z },
            3,
          );
        }
      }
    } else {
      this.stepTimer = 0;
    }

    if (particles.takeSwing()) this.swing = SWING_TIME;
    this.swing = Math.max(0, this.swing - dt);
    this.wasOnGround = player.onGround;
  }

  view(): FeelView {
    return { bob: this.bobValue, sway: this.swayValue, roll: this.rollValue, dip: this.dipValue };
  }

  /** A small paper hand in the lower right, with a short swing arc. */
  handState(player: Player): MobRenderState {
    const eye = player.eyePosition();
    const forward = player.lookDirection();
    const rightX = Math.cos(player.yaw);
    const rightZ = -Math.sin(player.yaw);
    const active = this.swing > 0;
    const arc = active ? Math.sin((1 - this.swing / SWING_TIME) * Math.PI) : 0;
    // Idle: park the hand below the view. Swing: lift it into the lower right.
    const drop = active ? 0.5 - arc * 0.1 : 3.0;
    return {
      id: 40000,
      kind: 'hand' as unknown as MobKind,
      position: {
        x: eye.x + forward.x * 0.85 + rightX * 0.42,
        y: eye.y - drop - this.dipValue + forward.y * 0.85,
        z: eye.z + forward.z * 0.85 + rightZ * 0.42,
      },
      yaw: player.yaw,
      health: 1,
      maxHealth: 1,
      flash: 0,
    };
  }
}
