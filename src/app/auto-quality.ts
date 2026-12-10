/**
 * Adaptive quality, phase 9.
 *
 * Watches the frame time and moves one quality tier at a time. Each tier first
 * shortens the render distance, then the shadow map, then the resolution scale,
 * so the cheapest thing goes before the picture gets soft.
 *
 * This module knows nothing about the renderer, the DOM or the presets table.
 * The caller feeds frame times in and applies the preset it hands back.
 */

import type { QualityPreset } from '../contracts';

/** Tiers from cheapest to richest. */
const LADDER: readonly QualityPreset[] = ['potato', 'low', 'high', 'ultra'];

export interface AutoQualityOptions {
  /** Average above this (ms) asks for one step down. */
  readonly stepDownMs?: number;
  /** Average below this (ms) asks for one step up. */
  readonly stepUpMs?: number;
  /** Shortest gap between two changes (ms). */
  readonly holdMs?: number;
  /** Length of the rolling average window (ms). */
  readonly windowMs?: number;
}

interface Sample {
  readonly ms: number;
  readonly at: number;
}

export class AutoQuality {
  private readonly stepDownMs: number;
  private readonly stepUpMs: number;
  private readonly holdMs: number;
  private readonly windowMs: number;
  private readonly samples: Sample[] = [];
  private tier: number;
  private lastChangeAt = -Infinity;

  constructor(start: QualityPreset, options: AutoQualityOptions = {}) {
    this.stepDownMs = options.stepDownMs ?? 20;
    this.stepUpMs = options.stepUpMs ?? 12;
    this.holdMs = options.holdMs ?? 2000;
    this.windowMs = options.windowMs ?? 1000;
    const index = LADDER.indexOf(start);
    this.tier = index >= 0 ? index : LADDER.indexOf('high');
  }

  /** The preset the game should be running right now. */
  preset(): QualityPreset {
    return LADDER[this.tier] ?? 'high';
  }

  /** Rolling average frame time in milliseconds. */
  average(): number {
    if (this.samples.length === 0) return 0;
    let sum = 0;
    for (const sample of this.samples) sum += sample.ms;
    return sum / this.samples.length;
  }

  /** Mean of the slowest hundredth of the window, in milliseconds. */
  low1Percent(): number {
    if (this.samples.length === 0) return 0;
    const sorted = this.samples.map((sample) => sample.ms).sort((a, b) => a - b);
    const take = Math.max(1, Math.round(sorted.length * 0.01));
    let sum = 0;
    for (let index = sorted.length - take; index < sorted.length; index += 1) sum += sorted[index] ?? 0;
    return sum / take;
  }

  /** Frame times in the window, oldest first, for a graph. */
  history(): number[] {
    return this.samples.map((sample) => sample.ms);
  }

  /**
   * Feeds one frame in. Returns the preset to apply when a step is due, or null
   * when nothing should change. At most one step per `holdMs`, so it cannot
   * flap between two tiers.
   */
  frame(ms: number, now: number): QualityPreset | null {
    if (!Number.isFinite(ms) || ms <= 0) return null;
    this.samples.push({ ms, at: now });
    while (this.samples.length > 0 && now - (this.samples[0]?.at ?? now) > this.windowMs) this.samples.shift();

    // Wait for a full window before the first judgement: a half-filled window
    // right after a load spike would step down for no reason.
    if (this.samples.length < 8) return null;
    if (now - this.lastChangeAt < this.holdMs) return null;

    const average = this.average();
    if (average > this.stepDownMs && this.tier > 0) {
      this.tier -= 1;
      this.lastChangeAt = now;
      this.samples.length = 0;
      return this.preset();
    }
    if (average < this.stepUpMs && this.tier < LADDER.length - 1) {
      this.tier += 1;
      this.lastChangeAt = now;
      this.samples.length = 0;
      return this.preset();
    }
    return null;
  }
}
