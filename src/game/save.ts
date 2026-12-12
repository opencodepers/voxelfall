/**
 * Phase 5 persistence: one localStorage key for the world.
 *
 * The save carries the seed, name, player, clock, inventory, changed blocks and
 * animal positions. Settings stay in their own key. Every read is defensive, so
 * a corrupt or blocked store returns a reason instead of throwing.
 */

import type { BlockId, GameSettings, InventoryState, ItemStack, Vec3 } from '../contracts';

export const SAVE_VERSION = 3;
/** Version 2 has no trade fields; it still loads and is upgraded on save. */
const ACCEPTED_VERSIONS: readonly number[] = [2, 3];
const SAVE_KEY = 'voxelfall:world:v2';
const SETTINGS_KEY = 'voxelfall:settings:v1';

/** Edit keys are `"worldX,worldY,worldZ"` with integer coordinates. */
export type EditKey = string;

export interface AnimalSave {
  kind: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface WorldSave {
  version: number;
  name: string;
  seed: number;
  player: { position: Vec3; yaw: number; pitch: number };
  timeOfDay: number;
  edits: Array<[EditKey, BlockId]>;
  inventory: InventoryState;
  animals: AnimalSave[];
  /** Trades done per villager. Missing in a version 2 save. */
  trades?: number[];
  /** True once the house chest gift is taken. Missing in a version 2 save. */
  chestOpened?: boolean;
  /** Chest contents keyed by "x,y,z": 27 slots each. Missing in older saves. */
  chests?: Record<string, Array<ItemStack | null>>;
  savedAt: number;
}

export interface SaveResult {
  ok: boolean;
  save?: WorldSave;
  reason?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function isVec3(value: unknown): value is Vec3 {
  return isRecord(value) && isFiniteNumber(value['x']) && isFiniteNumber(value['y']) && isFiniteNumber(value['z']);
}

function isItemStack(value: unknown): value is ItemStack {
  if (!isRecord(value)) return false;
  if (typeof value['itemId'] !== 'string' || value['itemId'].length === 0) return false;
  if (!isInteger(value['count'], 1, 9999)) return false;
  if (value['durability'] !== undefined && !isInteger(value['durability'], 0, 999999)) return false;
  return true;
}

function isInventory(value: unknown): value is InventoryState {
  if (!isRecord(value) || !Array.isArray(value['slots'])) return false;
  if (!isInteger(value['selected'], 0, 999)) return false;
  return value['slots'].every((slot) => slot === null || isItemStack(slot));
}

function isEdit(value: unknown): value is [EditKey, BlockId] {
  if (!Array.isArray(value) || value.length !== 2) return false;
  const key = value[0];
  const blockId = value[1];
  if (typeof key !== 'string' || !/^-?\d+,-?\d+,-?\d+$/.test(key)) return false;
  return isInteger(blockId, 0, 65535);
}

function isAnimal(value: unknown): value is AnimalSave {
  return (
    isRecord(value) &&
    typeof value['kind'] === 'string' &&
    isFiniteNumber(value['x']) &&
    isFiniteNumber(value['y']) &&
    isFiniteNumber(value['z']) &&
    isFiniteNumber(value['yaw'])
  );
}

function isTradeCounts(value: unknown): boolean {
  return Array.isArray(value) && value.every((entry) => isInteger(entry, 0, 99));
}

/** A chest map is a record of position keys to slot arrays; bad entries drop. */
function isChests(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return Object.entries(value).every(([key, slots]) => {
    if (!/^-?\d+,-?\d+,-?\d+$/.test(key)) return false;
    return Array.isArray(slots) && slots.length <= 27;
  });
}

function isWorldSave(value: unknown): value is WorldSave {
  return (
    isRecord(value) &&
    ACCEPTED_VERSIONS.includes(value['version'] as number) &&
    (value['trades'] === undefined || isTradeCounts(value['trades'])) &&
    (value['chestOpened'] === undefined || typeof value['chestOpened'] === 'boolean') &&
    (value['chests'] === undefined || isChests(value['chests'])) &&
    typeof value['name'] === 'string' &&
    isInteger(value['seed'], 0, 0xffffffff) &&
    isRecord(value['player']) &&
    isVec3(value['player']['position']) &&
    isFiniteNumber(value['player']['yaw']) &&
    isFiniteNumber(value['player']['pitch']) &&
    isFiniteNumber(value['timeOfDay']) &&
    Array.isArray(value['edits']) &&
    value['edits'].every(isEdit) &&
    isInventory(value['inventory']) &&
    Array.isArray(value['animals']) &&
    value['animals'].every(isAnimal) &&
    isFiniteNumber(value['savedAt'])
  );
}

/** Save the world under the single world key. */
export async function saveWorld(save: WorldSave): Promise<SaveResult> {
  if (!isWorldSave(save)) return { ok: false, reason: 'Save data is invalid.' };
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'Could not save the world.' };
  }
}

/** Load the world. A missing or corrupt save returns `ok: false` with a reason. */
export async function loadWorld(): Promise<SaveResult> {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return { ok: false, reason: 'No save found.' };
    const parsed: unknown = JSON.parse(raw);
    if (!isWorldSave(parsed)) return { ok: false, reason: 'The save is corrupt or from another version.' };
    return { ok: true, save: parsed };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'Could not read the save.' };
  }
}

/** True only when a readable save exists. */
export async function hasSave(): Promise<boolean> {
  const result = await loadWorld();
  return result.ok;
}

/** Size of the stored world save, for the title and pause screens. */
export function saveSize(): { bytes: number; version: number } | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isWorldSave(parsed)) return { bytes: raw.length, version: 0 };
    return { bytes: raw.length, version: parsed.version };
  } catch {
    return null;
  }
}

export function deleteSave(): boolean {
  try {
    localStorage.removeItem(SAVE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function saveSettings(settings: GameSettings): boolean {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

export function loadSettings(): Partial<GameSettings> | null {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    return parsed as Partial<GameSettings>;
  } catch {
    return null;
  }
}

export function clearSettings(): boolean {
  try {
    localStorage.removeItem(SETTINGS_KEY);
    return true;
  } catch {
    return false;
  }
}
