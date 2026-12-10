/**
 * VOXELFALL procedural audio.
 *
 * Every sound is synthesised with the Web Audio API. There are no audio files
 * and no network requests. The engine stays silent until `init()`/`resume()` is
 * called from a user gesture, then keeps a small, bounded set of nodes alive.
 */

import type { MaterialSound } from '../contracts';

export type AmbientScene =
  | 'meadow'
  | 'forest'
  | 'cherry'
  | 'shore'
  | 'ocean'
  | 'desert'
  | 'snow'
  | 'mountain'
  | 'peak'
  | 'cave'
  | 'underwater';

export interface AudioVolumes {
  master: number;
  music: number;
  sfx: number;
}

interface AmbientLayer {
  readonly source: AudioBufferSourceNode;
  readonly gain: GainNode;
  readonly filter: BiquadFilterNode;
}

interface NoiseOptions {
  duration: number;
  gain: number;
  filter: BiquadFilterType;
  frequency: number;
  q?: number;
  attack?: number;
  playbackRate?: number;
  destination?: AudioNode;
}

interface ToneOptions {
  frequency: number;
  duration: number;
  gain: number;
  type?: OscillatorType;
  slideTo?: number;
  attack?: number;
  destination?: AudioNode;
}

const MAX_ACTIVE_NODES = 48;
const SILENCE = 0.0001;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export class AudioEngine {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private music: GainNode | null = null;
  private sfx: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private readonly active = new Set<AudioScheduledSourceNode>();
  private readonly ambientLayers: AmbientLayer[] = [];
  private ambientKey = '';
  private pendingAmbient: { scene: AmbientScene; timeOfDay: number; underwater: boolean } | null = null;
  private birdTimer = 0;
  private cricketTimer = 0;
  private lastFootstep = 0;
  private lastMine = 0;
  private volumes: AudioVolumes = { master: 0.8, music: 0.55, sfx: 0.85 };
  private disposed = false;

  get ready(): boolean {
    return this.context !== null && this.context.state === 'running';
  }

  get currentVolumes(): Readonly<AudioVolumes> {
    return this.volumes;
  }

  /** Must be called from a click/key/touch handler. Safe to call repeatedly. */
  async init(): Promise<void> {
    if (this.disposed) return;
    if (this.context) {
      await this.resume();
      return;
    }
    try {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const context = new Ctor();
      this.context = context;
      this.master = context.createGain();
      this.music = context.createGain();
      this.sfx = context.createGain();
      this.master.gain.value = this.volumes.master;
      this.music.gain.value = this.volumes.music;
      this.sfx.gain.value = this.volumes.sfx;
      this.music.connect(this.master);
      this.sfx.connect(this.master);
      this.master.connect(context.destination);
      this.noise = this.createNoiseBuffer(context);
      await this.resume();
      if (this.pendingAmbient) {
        const pending = this.pendingAmbient;
        this.pendingAmbient = null;
        this.setAmbient(pending.scene, pending.timeOfDay, pending.underwater);
      }
    } catch {
      // Audio is optional. A blocked or unavailable context must not break play.
      this.context = null;
    }
  }

  async resume(): Promise<void> {
    if (this.disposed) return;
    if (!this.context) {
      await this.init();
      return;
    }
    if (this.context.state === 'suspended') {
      try {
        await this.context.resume();
      } catch {
        // The browser may still refuse until the next gesture.
      }
    }
  }

  setVolumes(master: number, music: number, sfx: number): void {
    this.volumes = {
      master: clamp01(master),
      music: clamp01(music),
      sfx: clamp01(sfx),
    };
    const context = this.context;
    if (!context) return;
    const now = context.currentTime;
    this.master?.gain.setTargetAtTime(this.volumes.master, now, 0.02);
    this.music?.gain.setTargetAtTime(this.volumes.music, now, 0.02);
    this.sfx?.gain.setTargetAtTime(this.volumes.sfx, now, 0.02);
  }

  /**
   * Select the ambient bed. Safe to call every frame; it only rebuilds when the
   * scene, day/night state or underwater state changes.
   */
  setAmbient(scene: AmbientScene, timeOfDay: number, underwater = false): void {
    if (this.disposed) return;
    const night = timeOfDay < 0.22 || timeOfDay > 0.8;
    const key = `${scene}:${night ? 'night' : 'day'}:${underwater ? 'under' : 'air'}`;
    if (key === this.ambientKey) {
      this.updateAmbientGains(scene, night, underwater);
      return;
    }
    this.ambientKey = key;
    if (!this.context || !this.music || !this.noise) {
      this.pendingAmbient = { scene, timeOfDay, underwater };
      return;
    }
    this.stopAmbientLayers();
    this.startAmbientLayers(scene, night, underwater);
  }

  stopAmbient(): void {
    this.ambientKey = '';
    this.pendingAmbient = null;
    this.clearTimers();
    this.stopAmbientLayers();
  }

  footstep(material: MaterialSound): void {
    const context = this.context;
    if (!context || !this.sfx) return;
    const now = context.currentTime;
    if (now - this.lastFootstep < 0.09) return;
    this.lastFootstep = now;
    switch (material) {
      case 'stone':
        this.noiseBurst({ duration: 0.09, gain: 0.12, filter: 'bandpass', frequency: 780, q: 0.8 });
        this.tone({ frequency: 120, duration: 0.07, gain: 0.05, type: 'triangle' });
        break;
      case 'wood':
        this.noiseBurst({ duration: 0.08, gain: 0.1, filter: 'lowpass', frequency: 620 });
        this.tone({ frequency: 190, duration: 0.06, gain: 0.06, type: 'triangle' });
        break;
      case 'sand':
        this.noiseBurst({ duration: 0.12, gain: 0.1, filter: 'highpass', frequency: 1500 });
        break;
      case 'glass':
        this.tone({ frequency: 1450, duration: 0.06, gain: 0.035, type: 'sine', slideTo: 1100 });
        break;
      case 'crystal':
        this.tone({ frequency: 1900, duration: 0.09, gain: 0.03, type: 'sine', slideTo: 1500 });
        break;
      case 'water':
        this.noiseBurst({ duration: 0.14, gain: 0.09, filter: 'lowpass', frequency: 520 });
        break;
      default:
        this.noiseBurst({ duration: 0.1, gain: 0.08, filter: 'lowpass', frequency: 420 });
        this.tone({ frequency: 95, duration: 0.06, gain: 0.035, type: 'triangle' });
        break;
    }
  }

  mine(material: MaterialSound): void {
    const context = this.context;
    if (!context || !this.sfx) return;
    const now = context.currentTime;
    if (now - this.lastMine < 0.055) return;
    this.lastMine = now;
    const frequency = material === 'stone' ? 900 : material === 'wood' ? 520 : material === 'sand' ? 1700 : 700;
    this.noiseBurst({ duration: 0.045, gain: 0.07, filter: 'bandpass', frequency, q: 1.4 });
    this.tone({ frequency: frequency * 0.35, duration: 0.04, gain: 0.025, type: 'square' });
  }

  breakBlock(material: MaterialSound): void {
    const low = material === 'stone' ? 110 : material === 'wood' ? 150 : 180;
    this.noiseBurst({ duration: 0.22, gain: 0.16, filter: 'lowpass', frequency: material === 'sand' ? 1600 : 900 });
    this.tone({ frequency: low, duration: 0.18, gain: 0.1, type: 'triangle', slideTo: low * 0.55 });
    if (material === 'glass' || material === 'crystal') {
      this.tone({ frequency: 1700, duration: 0.16, gain: 0.05, type: 'sine', slideTo: 900 });
    }
  }

  place(material: MaterialSound): void {
    const low = material === 'stone' ? 130 : material === 'wood' ? 170 : 200;
    this.tone({ frequency: low, duration: 0.1, gain: 0.09, type: 'triangle', slideTo: low * 0.7 });
    this.noiseBurst({ duration: 0.08, gain: 0.06, filter: 'lowpass', frequency: 700 });
  }

  splash(): void {
    this.noiseBurst({ duration: 0.35, gain: 0.14, filter: 'highpass', frequency: 700 });
    this.tone({ frequency: 420, duration: 0.28, gain: 0.05, type: 'sine', slideTo: 120 });
  }

  uiClick(): void {
    this.tone({ frequency: 660, duration: 0.045, gain: 0.035, type: 'square', slideTo: 520 });
  }

  bird(): void {
    if (!this.context || !this.music) return;
    const base = randomBetween(1500, 2600);
    const chirps = 2 + Math.floor(Math.random() * 3);
    for (let index = 0; index < chirps; index += 1) {
      const delay = index * randomBetween(0.07, 0.14);
      this.tone({
        frequency: base + randomBetween(-220, 220),
        duration: 0.07,
        gain: 0.025,
        type: 'sine',
        slideTo: base + randomBetween(180, 520),
        attack: 0.005,
        destination: this.music,
        delay,
      });
    }
  }

  cricket(): void {
    if (!this.context || !this.music) return;
    const base = randomBetween(3200, 4300);
    for (let index = 0; index < 3; index += 1) {
      this.tone({
        frequency: base,
        duration: 0.035,
        gain: 0.012,
        type: 'sine',
        attack: 0.002,
        destination: this.music,
        delay: index * 0.055,
      });
    }
  }

  mobHit(): void {
    this.noiseBurst({ duration: 0.12, gain: 0.12, filter: 'bandpass', frequency: 420, q: 0.9 });
    this.tone({ frequency: 160, duration: 0.12, gain: 0.07, type: 'sawtooth', slideTo: 90 });
  }

  hurt(): void {
    this.tone({ frequency: 220, duration: 0.24, gain: 0.08, type: 'sawtooth', slideTo: 90 });
    this.noiseBurst({ duration: 0.16, gain: 0.06, filter: 'lowpass', frequency: 500 });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopAmbient();
    for (const node of this.active) {
      try {
        node.stop();
      } catch {
        // Already stopped.
      }
    }
    this.active.clear();
    this.master?.disconnect();
    this.music?.disconnect();
    this.sfx?.disconnect();
    this.master = null;
    this.music = null;
    this.sfx = null;
    this.noise = null;
    const context = this.context;
    this.context = null;
    if (context && context.state !== 'closed') {
      void context.close().catch(() => undefined);
    }
  }

  private createNoiseBuffer(context: AudioContext): AudioBuffer {
    const length = Math.max(1, Math.floor(context.sampleRate * 2));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let index = 0; index < length; index += 1) {
      const white = Math.random() * 2 - 1;
      // A little smoothing keeps the bed from sounding like pure static.
      last = last * 0.72 + white * 0.28;
      data[index] = last;
    }
    return buffer;
  }

  private noiseBurst(options: NoiseOptions): void {
    const context = this.context;
    const destination = options.destination ?? this.sfx;
    if (!context || !destination || !this.noise) return;
    if (this.active.size >= MAX_ACTIVE_NODES) return;
    const now = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = this.noise;
    source.playbackRate.value = options.playbackRate ?? 1;
    const filter = context.createBiquadFilter();
    filter.type = options.filter;
    filter.frequency.value = options.frequency;
    filter.Q.value = options.q ?? 0.7;
    const gain = context.createGain();
    const attack = Math.max(0.001, options.attack ?? 0.004);
    gain.gain.setValueAtTime(SILENCE, now);
    gain.gain.linearRampToValueAtTime(options.gain, now + attack);
    gain.gain.exponentialRampToValueAtTime(SILENCE, now + options.duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(destination);
    this.track(source);
    source.start(now);
    source.stop(now + options.duration + 0.03);
  }

  private tone(options: ToneOptions & { delay?: number }): void {
    const context = this.context;
    const destination = options.destination ?? this.sfx;
    if (!context || !destination) return;
    if (this.active.size >= MAX_ACTIVE_NODES) return;
    const now = context.currentTime + Math.max(0, options.delay ?? 0);
    const oscillator = context.createOscillator();
    oscillator.type = options.type ?? 'sine';
    oscillator.frequency.setValueAtTime(Math.max(20, options.frequency), now);
    if (options.slideTo !== undefined) {
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, options.slideTo), now + options.duration);
    }
    const gain = context.createGain();
    const attack = Math.max(0.001, options.attack ?? 0.006);
    gain.gain.setValueAtTime(SILENCE, now);
    gain.gain.linearRampToValueAtTime(options.gain, now + attack);
    gain.gain.exponentialRampToValueAtTime(SILENCE, now + options.duration);
    oscillator.connect(gain);
    gain.connect(destination);
    this.track(oscillator);
    oscillator.start(now);
    oscillator.stop(now + options.duration + 0.03);
  }

  private track(node: AudioScheduledSourceNode): void {
    this.active.add(node);
    node.addEventListener(
      'ended',
      () => {
        this.active.delete(node);
      },
      { once: true },
    );
  }

  private startAmbientLayers(scene: AmbientScene, night: boolean, underwater: boolean): void {
    const context = this.context;
    const music = this.music;
    if (!context || !music || !this.noise) return;

    const wind = this.createLoopLayer(480, 0.7, 0.04);
    const water = this.createLoopLayer(760, 1.1, 0.03);
    if (wind) this.ambientLayers.push(wind);
    if (water) this.ambientLayers.push(water);
    this.updateAmbientGains(scene, night, underwater);

    if (!night) {
      this.birdTimer = window.setInterval(() => {
        if (this.ready && Math.random() < 0.7) this.bird();
      }, randomBetween(3800, 7200));
    } else {
      this.cricketTimer = window.setInterval(() => {
        if (this.ready) this.cricket();
      }, randomBetween(900, 1800));
    }
  }

  private createLoopLayer(frequency: number, q: number, gainValue: number): AmbientLayer | null {
    const context = this.context;
    const music = this.music;
    if (!context || !music || !this.noise) return null;
    const source = context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = context.createGain();
    gain.gain.value = 0;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(music);
    this.track(source);
    source.start();
    gain.gain.setTargetAtTime(gainValue, context.currentTime, 0.8);
    return { source, gain, filter };
  }

  private updateAmbientGains(scene: AmbientScene, night: boolean, underwater: boolean): void {
    const context = this.context;
    if (!context || this.ambientLayers.length < 2) return;
    const now = context.currentTime;
    const wind = this.ambientLayers[0];
    const water = this.ambientLayers[1];
    if (!wind || !water) return;
    const open = scene === 'meadow' || scene === 'forest' || scene === 'cherry' || scene === 'mountain' || scene === 'peak';
    const wet = scene === 'shore' || scene === 'ocean' || underwater;
    const windGain = underwater ? 0.012 : open ? (night ? 0.035 : 0.05) : 0.022;
    const waterGain = underwater ? 0.09 : wet ? 0.055 : scene === 'cave' ? 0.008 : 0.012;
    wind.gain.gain.setTargetAtTime(windGain, now, 0.7);
    water.gain.gain.setTargetAtTime(waterGain, now, 0.7);
    wind.filter.frequency.setTargetAtTime(underwater ? 260 : open ? 520 : 380, now, 0.7);
    water.filter.frequency.setTargetAtTime(underwater ? 420 : wet ? 900 : 620, now, 0.7);
  }

  private stopAmbientLayers(): void {
    const context = this.context;
    for (const layer of this.ambientLayers) {
      try {
        if (context) {
          layer.gain.gain.setTargetAtTime(0, context.currentTime, 0.12);
          layer.source.stop(context.currentTime + 0.35);
        } else {
          layer.source.stop();
        }
      } catch {
        // Already stopped.
      }
    }
    this.ambientLayers.length = 0;
  }

  private clearTimers(): void {
    if (this.birdTimer) window.clearInterval(this.birdTimer);
    if (this.cricketTimer) window.clearInterval(this.cricketTimer);
    this.birdTimer = 0;
    this.cricketTimer = 0;
  }
}

/** Shared engine. The app calls `init()` from its first gesture. */
export const audio = new AudioEngine();
