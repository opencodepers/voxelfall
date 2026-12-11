/**
 * The six face directions, the face table the mesher sweeps, and the small
 * block questions the sweep asks: opaque, draw this face, and how much a block
 * sways.
 */

import { CHUNK_HEIGHT, CHUNK_SIZE, type BlockDefinition, type BlockId, type BlockRegistry, type FaceName } from '../contracts';

export type Lookup = readonly (BlockDefinition | undefined)[];

export interface FaceSpec {
  readonly name: FaceName;
  readonly normal: readonly [number, number, number];
  readonly fixed: number;
  readonly uAxis: 0 | 1 | 2;
  readonly vAxis: 0 | 1 | 2;
  readonly uSize: number;
  readonly vSize: number;
  readonly cornerU: readonly [number, number, number, number];
  readonly cornerV: readonly [number, number, number, number];
  readonly uv: readonly (readonly [number, number])[];
  readonly faceLight: number;
}

export const FACES: readonly FaceSpec[] = [
  {
    name: 'east',
    normal: [1, 0, 0],
    fixed: 1,
    uAxis: 2,
    vAxis: 1,
    uSize: CHUNK_SIZE,
    vSize: CHUNK_HEIGHT,
    cornerU: [1, 0, 0, 1],
    cornerV: [0, 0, 1, 1],
    uv: [
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 0],
    ],
    faceLight: 1,
  },
  {
    name: 'west',
    normal: [-1, 0, 0],
    fixed: 0,
    uAxis: 2,
    vAxis: 1,
    uSize: CHUNK_SIZE,
    vSize: CHUNK_HEIGHT,
    cornerU: [0, 1, 1, 0],
    cornerV: [0, 0, 1, 1],
    uv: [
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 0],
    ],
    faceLight: 0.97,
  },
  {
    name: 'north',
    normal: [0, 0, -1],
    fixed: 0,
    uAxis: 0,
    vAxis: 1,
    uSize: CHUNK_SIZE,
    vSize: CHUNK_HEIGHT,
    cornerU: [1, 0, 0, 1],
    cornerV: [0, 0, 1, 1],
    uv: [
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 0],
    ],
    faceLight: 0.94,
  },
  {
    name: 'south',
    normal: [0, 0, 1],
    fixed: 1,
    uAxis: 0,
    vAxis: 1,
    uSize: CHUNK_SIZE,
    vSize: CHUNK_HEIGHT,
    cornerU: [0, 1, 1, 0],
    cornerV: [0, 0, 1, 1],
    uv: [
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 0],
    ],
    faceLight: 0.9,
  },
  {
    name: 'up',
    normal: [0, 1, 0],
    fixed: 1,
    uAxis: 0,
    vAxis: 2,
    uSize: CHUNK_SIZE,
    vSize: CHUNK_SIZE,
    cornerU: [0, 0, 1, 1],
    cornerV: [0, 1, 1, 0],
    uv: [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 0],
    ],
    faceLight: 1,
  },
  {
    name: 'down',
    normal: [0, -1, 0],
    fixed: 0,
    uAxis: 0,
    vAxis: 2,
    uSize: CHUNK_SIZE,
    vSize: CHUNK_SIZE,
    cornerU: [0, 1, 1, 0],
    cornerV: [0, 0, 1, 1],
    uv: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    faceLight: 0.78,
  },
];

export function buildLookup(registry: BlockRegistry): Lookup {
  const lookup: (BlockDefinition | undefined)[] = [];
  for (const definition of registry.all()) lookup[definition.id] = definition;
  return lookup;
}

export function isOpaque(definition: BlockDefinition | undefined): boolean {
  return definition !== undefined && definition.solid && !definition.transparent && !definition.liquid;
}

export function shouldDrawFace(
  current: BlockDefinition,
  neighbourId: BlockId,
  neighbour: BlockDefinition | undefined,
): boolean {
  if (neighbourId === 0 || neighbour === undefined) return true;
  if (current.transparent && neighbour.id === current.id) return false;
  if (!neighbour.solid) return true;
  return !isOpaque(neighbour);
}

export function swayFor(definition: BlockDefinition): number {
  switch (definition.name) {
    case 'canopy':
      return 0.52;
    case 'cherryleaves':
      return 0.68;
    case 'wildflowers':
      return 1;
    case 'torch':
      return 0.3;
    case 'cactus':
      return 0.12;
    default:
      return 0;
  }
}

export function vertexAo(sideA: boolean, sideB: boolean, corner: boolean): number {
  if (sideA && sideB) return 0.4;
  return 1 - (Number(sideA) + Number(sideB) + Number(corner)) * 0.16;
}
