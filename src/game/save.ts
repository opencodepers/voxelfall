/**
 * Phase 4 persistence.
 *
 * The world save lives in IndexedDB under one key. Settings live in
 * localStorage so they survive even when the world database is unavailable.
 * Every public function is defensive: a missing, corrupt or blocked store
 * returns a reason instead of throwing into the game loop.
 */

import type { BlockId, GameSettings, InventoryState, ItemStack, Vec3 } from '../contracts';

export const SAVE_VERSION = 1;

/** Edit keys are `"worldX,worldY,worldZ"` with integer coordinates. */
export type EditKey = string;

export interface WorldSave {
  version: number;
  seed: number;
  player: {
    position: Vec3;
    yaw: number;
    pitch: number;
  };
  timeOfDay: number;
  /** Sparse block edits; terrain and structures regenerate from the seed. */
  edits: Array<[EditKey, BlockId]>;
  inventory: InventoryState;
  settings: GameSettings;
  savedAt: number;
}

export interface SaveResult {
  ok: boolean;
  save?: WorldSave;
  reason?: string;
}

const DB_NAME = 'voxelfall';
const DB_VERSION = 1;
const STORE_NAME = 'world';
const SAVE_KEY = 'save';
const SETTINGS_KEY = 'voxelfall:settings:v1';
const OPEN_TIMEOUT_MS = 4000;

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

function isPartialSettings(value: Record<string, unknown>): boolean {
  const checks: Array<[string, (entry: unknown) => boolean]> = [
    ['quality', (entry) => typeof entry === 'string'],
    ['shaderPack', (entry) => typeof entry === 'string'],
    ['fov', isFiniteNumber],
    ['renderDistance', isFiniteNumber],
    ['sensitivity', isFiniteNumber],
    ['uiScale', isFiniteNumber],
    ['showFps', (entry) => typeof entry === 'boolean'],
    ['antialias', (entry) => typeof entry === 'string'],
    ['ssao', (entry) => typeof entry === 'boolean'],
    ['masterVolume', isFiniteNumber],
    ['musicVolume', isFiniteNumber],
    ['sfxVolume', isFiniteNumber],
    ['inputMode', (entry) => typeof entry === 'string'],
  ];
  return checks.every(([key, check]) => value[key] === undefined || check(value[key]));
}

function isSettings(value: unknown): value is GameSettings {
  if (!isRecord(value)) return false;
  return (
    typeof value['quality'] === 'string' &&
    typeof value['shaderPack'] === 'string' &&
    isFiniteNumber(value['fov']) &&
    isFiniteNumber(value['renderDistance']) &&
    isFiniteNumber(value['sensitivity']) &&
    isFiniteNumber(value['uiScale']) &&
    typeof value['showFps'] === 'boolean'
  );
}

function isEdit(value: unknown): value is [EditKey, BlockId] {
  if (!Array.isArray(value) || value.length !== 2) return false;
  const key = value[0];
  const blockId = value[1];
  if (typeof key !== 'string' || !/^-?\d+,-?\d+,-?\d+$/.test(key)) return false;
  return isInteger(blockId, 0, 65535);
}

function isWorldSave(value: unknown): value is WorldSave {
  if (!isRecord(value)) return false;
  if (value['version'] !== SAVE_VERSION) return false;
  if (!isInteger(value['seed'], 0, 0xffffffff)) return false;
  if (!isRecord(value['player'])) return false;
  if (!isVec3(value['player']['position'])) return false;
  if (!isFiniteNumber(value['player']['yaw']) || !isFiniteNumber(value['player']['pitch'])) return false;
  if (!isFiniteNumber(value['timeOfDay']) || value['timeOfDay'] < 0 || value['timeOfDay'] > 1) return false;
  if (!Array.isArray(value['edits']) || !value['edits'].every(isEdit)) return false;
  if (!isInventory(value['inventory'])) return false;
  if (!isSettings(value['settings'])) return false;
  if (!isFiniteNumber(value['savedAt'])) return false;
  return true;
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null): void => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(db);
    };

    const timer = window.setTimeout(() => finish(null), OPEN_TIMEOUT_MS);
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch {
      finish(null);
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => finish(request.result);
    request.onerror = () => finish(null);
    request.onblocked = () => finish(null);
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed.'));
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction aborted.'));
  });
}

/** Save the world. Returns a reason instead of throwing when storage is blocked. */
export async function saveWorld(save: WorldSave): Promise<SaveResult> {
  if (!isWorldSave(save)) return { ok: false, reason: 'Save data is invalid.' };

  const db = await openDatabase();
  if (!db) return { ok: false, reason: 'IndexedDB is not available.' };

  try {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const done = transactionDone(transaction);
    transaction.objectStore(STORE_NAME).put(save, SAVE_KEY);
    await done;
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'Could not save the world.' };
  } finally {
    db.close();
  }
}

/** Load the world. A missing or corrupt save returns `ok: false` with a reason. */
export async function loadWorld(): Promise<SaveResult> {
  const db = await openDatabase();
  if (!db) return { ok: false, reason: 'IndexedDB is not available.' };

  try {
    const transaction = db.transaction(STORE_NAME, 'readonly');
    const done = transactionDone(transaction);
    const value = await requestResult(transaction.objectStore(STORE_NAME).get(SAVE_KEY));
    await done;
    if (value === undefined) return { ok: false, reason: 'No save found.' };
    if (!isWorldSave(value)) return { ok: false, reason: 'The save is corrupt or from another version.' };
    return { ok: true, save: value };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'Could not read the save.' };
  } finally {
    db.close();
  }
}

/** True only when a readable save exists. */
export async function hasSave(): Promise<boolean> {
  const result = await loadWorld();
  return result.ok;
}

/** Delete the world save. Returns false when storage is unavailable. */
export async function deleteSave(): Promise<boolean> {
  const db = await openDatabase();
  if (!db) return false;

  try {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const done = transactionDone(transaction);
    transaction.objectStore(STORE_NAME).delete(SAVE_KEY);
    await done;
    return true;
  } catch {
    return false;
  } finally {
    db.close();
  }
}

/** Persist settings. Returns false when localStorage is blocked. */
export function saveSettings(settings: GameSettings): boolean {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

/** Read settings. Returns null when missing, corrupt or blocked. */
export function loadSettings(): Partial<GameSettings> | null {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    if (!isPartialSettings(parsed)) return null;
    return parsed as Partial<GameSettings>;
  } catch {
    return null;
  }
}

/** Remove persisted settings. Returns false when localStorage is blocked. */
export function clearSettings(): boolean {
  try {
    localStorage.removeItem(SETTINGS_KEY);
    return true;
  } catch {
    return false;
  }
}
