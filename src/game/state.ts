import type { GameSettings, GameState } from '../contracts';
import { DEFAULT_HOTBAR } from '../world/blocks';

export const DEFAULT_SETTINGS: GameSettings = {
  quality: 'high',
  shaderPack: 'stylized',
  fov: 68,
  renderDistance: 5,
  sensitivity: 1,
  uiScale: 1,
  showFps: true,
  antialias: 'fxaa',
  ssao: false,
  masterMuted: false,
};

export function createInitialGameState(settings: Partial<GameSettings> = {}): GameState {
  return {
    mode: 'boot',
    seed: 36657,
    tick: 0,
    worldTime: 0.7,
    timeOfDay: 0.7,
    tool: 'none',
    inventoryOpen: false,
    loading: { active: false, progress: 0, stage: '', detail: '' },
    settings: { ...DEFAULT_SETTINGS, ...settings },
    player: {
      position: { x: 8, y: 18, z: 24 },
      yaw: 0,
      pitch: 0,
      onGround: false,
      selectedSlot: 0,
    },
    hotbar: [...DEFAULT_HOTBAR],
    stats: { fps: 0, frameMs: 0, triangles: 0, drawCalls: 0, chunksVisible: 0 },
  };
}
