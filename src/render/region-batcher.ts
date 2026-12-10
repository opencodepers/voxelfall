/**
 * Region batching, phase 6.
 *
 * A chunk is 16 blocks wide, so a 4x4 group of chunks is 64 blocks wide and
 * lines up on the world grid. This module turns the geometries of one such
 * region into a single merged geometry, which cuts one draw call per chunk down
 * to one per region.
 *
 * The merge is written by hand over the typed arrays. The shader reads the same
 * attributes with the same names as before, so the image does not change.
 * Nothing here imports the renderer, so it builds on its own.
 */

import * as THREE from 'three';
import { CHUNK_SIZE } from '../contracts';

/** Chunks per region edge. */
export const REGION_CHUNKS = 4;
/** Region edge in blocks. */
export const REGION_SIZE = CHUNK_SIZE * REGION_CHUNKS;

/** Which mesh layer of a chunk a merge call is working on. */
export type RegionLayer = 'opaque' | 'water';

/** Vertex attributes the terrain material reads, in the order the mesher makes them. */
export const OPAQUE_ATTRIBUTES = [
  'position',
  'normal',
  'uv',
  'aAo',
  'aLight',
  'aLayer',
  'aSky',
  'aTile',
  'aBlock',
  'aSway',
  'aRoughness',
  'aSpecular',
] as const;

/** Vertex attributes the water material reads. */
export const WATER_ATTRIBUTES = ['position', 'normal', 'uv', 'aSky', 'aBlock', 'aDepth'] as const;

/** One chunk's geometry inside a region. */
export interface RegionChunk {
  readonly cx: number;
  readonly cz: number;
  readonly geometry: THREE.BufferGeometry;
}

/** `floor(cx/4) + ':' + floor(cz/4)`. */
export function regionKey(cx: number, cz: number): string {
  return `${Math.floor(cx / REGION_CHUNKS)}:${Math.floor(cz / REGION_CHUNKS)}`;
}

/** First chunk index (x or z) of the region that holds this chunk. */
export function regionOrigin(cx: number, cz: number): { chunkX: number; chunkZ: number } {
  return {
    chunkX: Math.floor(cx / REGION_CHUNKS) * REGION_CHUNKS,
    chunkZ: Math.floor(cz / REGION_CHUNKS) * REGION_CHUNKS,
  };
}

function attributeNamesFor(layer: RegionLayer): readonly string[] {
  return layer === 'water' ? WATER_ATTRIBUTES : OPAQUE_ATTRIBUTES;
}

interface MergedAttribute {
  readonly name: string;
  readonly itemSize: number;
  readonly array: Float32Array | Uint16Array | Uint32Array;
}

/**
 * Merges the geometries of one region into a single geometry.
 *
 * Positions are offset by `cx*16 - regionX*64` and `cz*16 - regionZ*64` by
 * writing into the merged position array, so normals and the other vertex data
 * stay untouched. The source geometries are disposed. Returns null when there is
 * nothing to draw.
 */
export function mergeRegion(entries: readonly RegionChunk[], layer: RegionLayer): THREE.BufferGeometry | null {
  if (entries.length === 0) return null;
  const origin = regionOrigin(entries[0]!.cx, entries[0]!.cz);
  const names = attributeNamesFor(layer).filter((name) => entries.every((entry) => entry.geometry.getAttribute(name)));

  let vertexTotal = 0;
  let indexTotal = 0;
  for (const entry of entries) {
    const position = entry.geometry.getAttribute('position');
    if (!position) continue;
    vertexTotal += position.count;
    indexTotal += entry.geometry.index ? entry.geometry.index.count : position.count;
  }
  if (vertexTotal === 0) return null;

  const merged: MergedAttribute[] = names.map((name) => {
    const source = entries[0]!.geometry.getAttribute(name);
    const array =
      name === 'aLayer'
        ? new Uint32Array(vertexTotal * source.itemSize)
        : new Float32Array(vertexTotal * source.itemSize);
    return { name, itemSize: source.itemSize, array };
  });
  const indexArray = vertexTotal > 65535 ? new Uint32Array(indexTotal) : new Uint16Array(indexTotal);

  let vertexOffset = 0;
  let indexOffset = 0;
  for (const entry of entries) {
    const position = entry.geometry.getAttribute('position');
    if (!position) continue;
    const offsetX = entry.cx * CHUNK_SIZE - origin.chunkX * CHUNK_SIZE;
    const offsetZ = entry.cz * CHUNK_SIZE - origin.chunkZ * CHUNK_SIZE;

    for (const target of merged) {
      const source = entry.geometry.getAttribute(target.name);
      const size = target.itemSize;
      const start = vertexOffset * size;
      const write = target.array as unknown as { set(value: ArrayLike<number>, offset: number): void };
      const values = source.array as unknown as ArrayLike<number>;
      write.set(values, start);
      if (target.name === 'position') {
        for (let vertex = 0; vertex < source.count; vertex += 1) {
          target.array[start + vertex * 3] = (values[vertex * 3] ?? 0) + offsetX;
          target.array[start + vertex * 3 + 2] = (values[vertex * 3 + 2] ?? 0) + offsetZ;
        }
      }
    }

    const sourceIndex = entry.geometry.index;
    for (let i = 0; i < (sourceIndex ? sourceIndex.count : position.count); i += 1) {
      const value = sourceIndex ? sourceIndex.getX(i) : i;
      indexArray[indexOffset + i] = value + vertexOffset;
    }
    indexOffset += sourceIndex ? sourceIndex.count : position.count;
    vertexOffset += position.count;
  }

  const geometry = new THREE.BufferGeometry();
  for (const target of merged) {
    geometry.setAttribute(target.name, new THREE.BufferAttribute(target.array, target.itemSize));
  }
  geometry.setIndex(new THREE.BufferAttribute(indexArray, 1));
  for (const entry of entries) entry.geometry.dispose();
  return geometry;
}
