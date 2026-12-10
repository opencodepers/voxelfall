/**
 * Block art source. The default is the Pixel Perfection Fidelity texture pack
 * (CC BY 4.0, see README "Art credits"); the code-drawn atlas stays available
 * as "Handcrafted". The choice is stored on its own so it survives between
 * sessions without touching the graphics settings block.
 */

export type TexturePackId = 'pack' | 'handcrafted';

const STORAGE_KEY = 'voxelfall.texturePack';

export const DEFAULT_TEXTURE_PACK: TexturePackId = 'pack';

export const TEXTURE_PACK_OPTIONS: readonly { id: TexturePackId; label: string; hint: string }[] = [
  { id: 'pack', label: 'Pixel Perfection', hint: 'Pixel Perfection Fidelity by XSSheep, CC BY 4.0' },
  { id: 'handcrafted', label: 'Handcrafted', hint: 'The original code-drawn atlas' },
];

export function readTexturePackPreference(): TexturePackId {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'handcrafted' || stored === 'pack') return stored;
  } catch {
    // Private mode or blocked storage: the default still applies.
  }
  return DEFAULT_TEXTURE_PACK;
}

export function saveTexturePackPreference(id: TexturePackId): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Nothing to persist to; the session keeps the current look.
  }
}

export function texturePackLabel(id: TexturePackId): string {
  return TEXTURE_PACK_OPTIONS.find((option) => option.id === id)?.label ?? 'Handcrafted';
}
