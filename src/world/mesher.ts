/**
 * Greedy chunk mesher. Runs in a worker.
 *
 * Visible faces are merged into rectangles when they share the same atlas tile,
 * ambient occlusion and smoothed sky/block light. UVs extend past 1 on merged
 * quads and the terrain shader wraps them inside the tile. Cross-shaped blocks
 * (torch, wildflowers) are emitted as two cutout planes.
 *
 * The merge key holds only what changes the picture in a way the eye can see:
 * the tile family, the mask kind, the biome, the face light and the four
 * corners' light and occlusion. The per-block variant and quarter turn are not
 * in the key, because they differ on every block and would stop the merge on
 * the first neighbour. A merged rectangle keeps the first block's variant, and
 * the shader wraps the tile over the whole rectangle.
 */

import {
  CHUNK_HEIGHT,
  CHUNK_SIZE,
  chunkIndex,
  type BlockDefinition,
  type BlockId,
  type BlockRegistry,
  type ChunkData,
  type ChunkMesh,
  type ChunkNeighbours,
  type FaceName,
  type MeshBounds,
  type Vec3,
} from '../contracts';
import { hashBlock, maskKind, tileOrientation, tintFamily, variantTileIndex } from '../art/atlas-layout';
import { biomeIndex } from '../art/biome-tint';
import { computeChunkLight } from './light';
import { biomeAt } from './worldgen';

type Lookup = readonly (BlockDefinition | undefined)[];

interface FaceSpec {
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

const FACES: readonly FaceSpec[] = [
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

function buildLookup(registry: BlockRegistry): Lookup {
  const lookup: (BlockDefinition | undefined)[] = [];
  for (const definition of registry.all()) lookup[definition.id] = definition;
  return lookup;
}

function isOpaque(definition: BlockDefinition | undefined): boolean {
  return definition !== undefined && definition.solid && !definition.transparent && !definition.liquid;
}

function shouldDrawFace(
  current: BlockDefinition,
  neighbourId: BlockId,
  neighbour: BlockDefinition | undefined,
): boolean {
  if (neighbourId === 0 || neighbour === undefined) return true;
  if (current.transparent && neighbour.id === current.id) return false;
  if (!neighbour.solid) return true;
  return !isOpaque(neighbour);
}

// ---------------------------------------------------------------------------
// Sampling across chunk borders
// ---------------------------------------------------------------------------

interface Sample {
  readonly id: BlockId;
  readonly sky: number;
  readonly block: number;
}

const AIR_SAMPLE: Sample = { id: 0, sky: 15, block: 0 };
const VOID_SAMPLE: Sample = { id: 0, sky: 0, block: 0 };

function sampleAt(
  chunk: ChunkData,
  neighbours: ChunkNeighbours,
  x: number,
  y: number,
  z: number,
): Sample {
  if (y >= CHUNK_HEIGHT) return AIR_SAMPLE;
  if (y < 0) return VOID_SAMPLE;

  const dx = x < 0 ? -1 : x >= CHUNK_SIZE ? 1 : 0;
  const dz = z < 0 ? -1 : z >= CHUNK_SIZE ? 1 : 0;
  let neighbour: ChunkData | undefined = chunk;
  if (dx === -1 && dz === -1) neighbour = neighbours.northWest;
  else if (dx === 1 && dz === -1) neighbour = neighbours.northEast;
  else if (dx === -1 && dz === 1) neighbour = neighbours.southWest;
  else if (dx === 1 && dz === 1) neighbour = neighbours.southEast;
  else if (dx === -1) neighbour = neighbours.west;
  else if (dx === 1) neighbour = neighbours.east;
  else if (dz === -1) neighbour = neighbours.north;
  else if (dz === 1) neighbour = neighbours.south;
  if (!neighbour) return AIR_SAMPLE;

  const localX = x - dx * CHUNK_SIZE;
  const localZ = z - dz * CHUNK_SIZE;
  const index = chunkIndex(localX, y, localZ);
  return {
    id: neighbour.blocks[index] ?? 0,
    sky: neighbour.skyLight?.[index] ?? 15,
    block: neighbour.blockLight?.[index] ?? 0,
  };
}

function swayFor(definition: BlockDefinition): number {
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

function vertexAo(sideA: boolean, sideB: boolean, corner: boolean): number {
  if (sideA && sideB) return 0.4;
  return 1 - (Number(sideA) + Number(sideB) + Number(corner)) * 0.16;
}

// ---------------------------------------------------------------------------
// Mesh construction
// ---------------------------------------------------------------------------

interface MaskCell {
  readonly layer: number;
  readonly ao: readonly number[];
  readonly sky: readonly number[];
  readonly block: readonly number[];
  readonly faceLight: number;
  readonly tile: number;
  readonly key: string;
  readonly sway: number;
  readonly roughness: number;
  readonly specular: number;
}

/**
 * Chunk mesh with one extra optional buffer: the per-vertex tile style.
 * Packed as orientation (0..7) + tint family (0..3) * 8 + jitter bucket * 32.
 */
export interface StyledChunkMesh extends ChunkMesh {
  readonly tiles?: Float32Array;
}

/**
 * Style code for one block face, from a hash of its world position.
 *
 * Bits, low to high: orientation 0..7, tint family 0..3, jitter bucket 0..31,
 * biome index 0..8, mask kind 0..2. Only the greyscale masks carry a biome.
 */
function tileCode(
  worldX: number,
  worldY: number,
  worldZ: number,
  texture: string,
  allowTurns: boolean,
  biome: number,
): number {
  const orientation = tileOrientation(hashBlock(worldX, worldY, worldZ, 53), allowTurns);
  const jitter = Math.min(31, Math.floor(hashBlock(worldX, worldY, worldZ, 89) * 32));
  const mask = maskKind(texture);
  const biomeBits = mask > 0 ? biome * 1024 + mask * 16384 : 0;
  return orientation + tintFamily(texture) * 8 + jitter * 32 + biomeBits;
}

export function meshChunk(
  chunk: ChunkData,
  registry: BlockRegistry,
  neighbours: ChunkNeighbours = {},
  seed = 0,
): StyledChunkMesh {
  if (!chunk.skyLight || !chunk.blockLight) computeChunkLight(chunk, registry, neighbours);

  // Biome per column, computed once per chunk and only for the mask tiles.
  const biomeCache = new Map<number, number>();
  const biomeAtColumn = (x: number, z: number): number => {
    const key = ((x & 0xffff) << 16) | (z & 0xffff);
    const cached = biomeCache.get(key);
    if (cached !== undefined) return cached;
    const value = biomeIndex(biomeAt(seed, x, z));
    biomeCache.set(key, value);
    return value;
  };
  const lookup = buildLookup(registry);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const aoValues: number[] = [];
  const lightValues: number[] = [];
  const skyValues: number[] = [];
  const blockValues: number[] = [];
  const swayValues: number[] = [];
  const tileValues: number[] = [];
  const roughValues: number[] = [];
  const specValues: number[] = [];
  const layers: number[] = [];
  const indices: number[] = [];
  let vertexCount = 0;

  const waterPositions: number[] = [];
  const waterNormals: number[] = [];
  const waterUvs: number[] = [];
  const waterSky: number[] = [];
  const waterBlock: number[] = [];
  const waterDepths: number[] = [];
  const waterIndices: number[] = [];
  let waterVertexCount = 0;
  const waterMin: Vec3 = { x: CHUNK_SIZE, y: CHUNK_HEIGHT, z: CHUNK_SIZE };
  const waterMax: Vec3 = { x: 0, y: 0, z: 0 };

  const min: Vec3 = { x: CHUNK_SIZE, y: CHUNK_HEIGHT, z: CHUNK_SIZE };
  const max: Vec3 = { x: 0, y: 0, z: 0 };

  const emitVertex = (
    px: number,
    py: number,
    pz: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
    ao: number,
    sky: number,
    block: number,
    faceLight: number,
    layer: number,
    sway: number,
    roughness: number,
    specular: number,
    tile: number,
  ): void => {
    positions.push(px, py, pz);
    normals.push(nx, ny, nz);
    uvs.push(u, v);
    aoValues.push(ao);
    lightValues.push(faceLight);
    skyValues.push(sky);
    blockValues.push(block);
    swayValues.push(sway);
    roughValues.push(roughness);
    specValues.push(specular);
    tileValues.push(tile);
    layers.push(layer);
    vertexCount += 1;
    min.x = Math.min(min.x, px);
    min.y = Math.min(min.y, py);
    min.z = Math.min(min.z, pz);
    max.x = Math.max(max.x, px);
    max.y = Math.max(max.y, py);
    max.z = Math.max(max.z, pz);
  };

  // Cross-shaped plants first.
  for (let y = 0; y < CHUNK_HEIGHT; y += 1) {
    for (let z = 0; z < CHUNK_SIZE; z += 1) {
      for (let x = 0; x < CHUNK_SIZE; x += 1) {
        const id = chunk.blocks[chunkIndex(x, y, z)] ?? 0;
        if (id === 0) continue;
        const definition = lookup[id];
        if (!definition || definition.shape !== 'cross') continue;
        const texture = definition.textures.up;
        const worldX = chunk.cx * CHUNK_SIZE + x;
        const worldY = chunk.cy * CHUNK_SIZE + y;
        const worldZ = chunk.cz * CHUNK_SIZE + z;
        const layer = variantTileIndex(texture, hashBlock(worldX, worldY, worldZ, 17));
        const maskType = maskKind(texture);
        const tile = tileCode(worldX, worldY, worldZ, texture, false, maskType > 0 ? biomeAtColumn(worldX, worldZ) : 0);
        const index = chunkIndex(x, y, z);
        const sky = (chunk.skyLight?.[index] ?? 15) / 15;
        const block = (chunk.blockLight?.[index] ?? 0) / 15;
        const faceLight = definition.emissive > 0 ? 1 + definition.emissive * 1.1 : 1;
        const sway = swayFor(definition);

        // Flowers and grass tufts are one block tall at most: never taller,
        // thinner than the cell, and nudged by a per-block hash so the field of
        // them never lines up. Same two planes, no extra meshes.
        const plant = definition.name === 'wildflowers';
        const lift = plant ? 0.03 : 0;
        const top = y + 1;
        const half = plant ? 0.19 : 0.35;
        const dither = plant ? (hashBlock(worldX, worldY, worldZ, 71) - 0.5) * 0.1 : 0;
        const centreX = 0.5 + dither;
        const centreZ = 0.5 - dither * 0.7;

        const planes: ReadonlyArray<readonly [number, number, number, number]> = [
          [centreX - half, centreZ - half, centreX + half, centreZ + half],
          [centreX + half, centreZ - half, centreX - half, centreZ + half],
        ];
        for (const [x0, z0, x1, z1] of planes) {
          const base = vertexCount;
          const foot = y + lift;
          emitVertex(x + x0, foot, z + z0, 0, 1, 0, 0, 1, 1, sky, block, faceLight, layer, sway, definition.roughness, definition.specular, tile);
          emitVertex(x + x1, foot, z + z1, 0, 1, 0, 1, 1, 1, sky, block, faceLight, layer, sway, definition.roughness, definition.specular, tile);
          emitVertex(x + x1, top, z + z1, 0, 1, 0, 1, 0, 1, sky, block, faceLight, layer, sway, definition.roughness, definition.specular, tile);
          emitVertex(x + x0, top, z + z0, 0, 1, 0, 0, 0, 1, sky, block, faceLight, layer, sway, definition.roughness, definition.specular, tile);
          indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
          indices.push(base + 2, base + 1, base, base + 3, base + 2, base);
        }
      }
    }
  }

  const stepU: [number, number, number] = [0, 0, 0];
  const stepV: [number, number, number] = [0, 0, 0];
  const normalAxis = (face: FaceSpec): 0 | 1 | 2 =>
    face.normal[0] !== 0 ? 0 : face.normal[1] !== 0 ? 1 : 2;

  for (const face of FACES) {
    const axis = normalAxis(face);
    const slices = axis === 1 ? CHUNK_HEIGHT : CHUNK_SIZE;
    stepU[0] = 0;
    stepU[1] = 0;
    stepU[2] = 0;
    stepU[face.uAxis] = 1;
    stepV[0] = 0;
    stepV[1] = 0;
    stepV[2] = 0;
    stepV[face.vAxis] = 1;

    for (let slice = 0; slice < slices; slice += 1) {
      const mask: (MaskCell | null)[] = new Array(face.uSize * face.vSize).fill(null);
      let hasFaces = false;

      for (let v = 0; v < face.vSize; v += 1) {
        for (let uIndex = 0; uIndex < face.uSize; uIndex += 1) {
          const px = [0, 0, 0] as [number, number, number];
          px[axis] = slice;
          px[face.uAxis] = uIndex;
          px[face.vAxis] = v;
          const [bx, by, bz] = px;
          const id = sampleAt(chunk, neighbours, bx, by, bz).id;
          if (id === 0) continue;
          const definition = lookup[id];
          if (!definition || definition.shape === 'cross') continue;
          // Brine is built into the separate translucent water buffers below.
          if (definition.name === 'brine') continue;

          const neighbourSample = sampleAt(chunk, neighbours, bx + face.normal[0], by + face.normal[1], bz + face.normal[2]);
          if (!shouldDrawFace(definition, neighbourSample.id, lookup[neighbourSample.id])) continue;

          const texture = definition.textures[face.name];
          const worldX = chunk.cx * CHUNK_SIZE + bx;
          const worldY = chunk.cy * CHUNK_SIZE + by;
          const worldZ = chunk.cz * CHUNK_SIZE + bz;
          // Variant and orientation come from the block's world position, so the
          // same block keeps its tile across chunk borders and no two neighbours
          // share a look. They stay out of the merge key below.
          const layer = variantTileIndex(texture, hashBlock(worldX, worldY, worldZ, 17));
          // Top and bottom tiles may also turn a quarter: they are read from above.
          const turns = face.name === 'up' || face.name === 'down';
          const maskType = maskKind(texture);
          const biomeValue = maskType > 0 ? biomeAtColumn(worldX, worldZ) : 0;
          const tile = tileCode(worldX, worldY, worldZ, texture, turns, biomeValue);
          const ao: number[] = [1, 1, 1, 1];
          const sky: number[] = [0, 0, 0, 0];
          const block: number[] = [0, 0, 0, 0];

          for (let corner = 0; corner < 4; corner += 1) {
            const su = (face.cornerU[corner] ?? 0) === 1 ? 1 : -1;
            const sv = (face.cornerV[corner] ?? 0) === 1 ? 1 : -1;
            const fx = bx + face.normal[0];
            const fy = by + face.normal[1];
            const fz = bz + face.normal[2];

            const sideA = sampleAt(chunk, neighbours, fx + stepU[0] * su, fy + stepU[1] * su, fz + stepU[2] * su);
            const sideB = sampleAt(chunk, neighbours, fx + stepV[0] * sv, fy + stepV[1] * sv, fz + stepV[2] * sv);
            const cornerSample = sampleAt(
              chunk,
              neighbours,
              fx + stepU[0] * su + stepV[0] * sv,
              fy + stepU[1] * su + stepV[1] * sv,
              fz + stepU[2] * su + stepV[2] * sv,
            );
            ao[corner] = vertexAo(
              isOpaque(lookup[sideA.id]),
              isOpaque(lookup[sideB.id]),
              isOpaque(lookup[cornerSample.id]),
            );

            const front = sampleAt(chunk, neighbours, fx, fy, fz);
            const lightSamples = [front, sideA, sideB, cornerSample];
            let skySum = 0;
            let blockSum = 0;
            for (const sample of lightSamples) {
              const opaque = isOpaque(lookup[sample.id]);
              skySum += opaque ? front.sky : sample.sky;
              blockSum += opaque ? front.block : sample.block;
            }
            sky[corner] = Math.round(skySum / 4) / 15;
            block[corner] = Math.round(blockSum / 4) / 15;
          }

          const faceLight = face.faceLight + definition.emissive * 1.1;
          // Merge key: family, mask and biome, the face light and the four
          // corners. No per-block variant or turn, so flat ground merges.
          const key = `${definition.name}|${tintFamily(texture)}|${maskType}|${biomeValue}|${faceLight.toFixed(
            2,
          )}|${ao.map((value) => Math.round(value * 20)).join(',')}|${sky
            .map((value) => Math.round(value * 15))
            .join(',')}|${block.map((value) => Math.round(value * 15)).join(',')}`;
          mask[uIndex + v * face.uSize] = { layer, ao, sky, block, faceLight, tile, key, sway: swayFor(definition), roughness: definition.roughness, specular: definition.specular };
          hasFaces = true;
        }
      }

      if (!hasFaces) continue;

      for (let v = 0; v < face.vSize; v += 1) {
        for (let uIndex = 0; uIndex < face.uSize; ) {
          const cell = mask[uIndex + v * face.uSize];
          if (!cell) {
            uIndex += 1;
            continue;
          }

          let width = 1;
          while (uIndex + width < face.uSize) {
            const next = mask[uIndex + width + v * face.uSize];
            if (!next || next.key !== cell.key) break;
            width += 1;
          }

          let height = 1;
          outer: while (v + height < face.vSize) {
            for (let testU = 0; testU < width; testU += 1) {
              const next = mask[uIndex + testU + (v + height) * face.uSize];
              if (!next || next.key !== cell.key) break outer;
            }
            height += 1;
          }

          const n = face.normal;
          const base = vertexCount;
          for (let corner = 0; corner < 4; corner += 1) {
            const cornerU = face.cornerU[corner] ?? 0;
            const cornerV = face.cornerV[corner] ?? 0;
            const position: [number, number, number] = [0, 0, 0];
            position[axis] = slice + face.fixed;
            position[face.uAxis] = uIndex + cornerU * width;
            position[face.vAxis] = v + cornerV * height;
            const uv = face.uv[corner] ?? [0, 0];
            emitVertex(
              position[0],
              position[1],
              position[2],
              n[0],
              n[1],
              n[2],
              uv[0] * width,
              uv[1] * height,
              cell.ao[corner] ?? 1,
              cell.sky[corner] ?? 1,
              cell.block[corner] ?? 0,
              cell.faceLight,
              cell.layer,
              cell.sway,
              cell.roughness,
              cell.specular,
              cell.tile,
            );
          }
          indices.push(base, base + 1, base + 2, base, base + 2, base + 3);

          for (let clearV = 0; clearV < height; clearV += 1) {
            for (let clearU = 0; clearU < width; clearU += 1) {
              mask[uIndex + clearU + (v + clearV) * face.uSize] = null;
            }
          }
          uIndex += width;
        }
      }
    }
  }

  // Separate translucent water pass. Water faces are not merged; the shader
  // needs one vertex per corner for waves and shore depth.
  for (let y = 0; y < CHUNK_HEIGHT; y += 1) {
    for (let z = 0; z < CHUNK_SIZE; z += 1) {
      for (let x = 0; x < CHUNK_SIZE; x += 1) {
        const index = chunkIndex(x, y, z);
        const id = chunk.blocks[index] ?? 0;
        const definition = lookup[id];
        if (!definition || definition.name !== 'brine') continue;

        let floorY = y;
        while (floorY > 0) {
          const below = sampleAt(chunk, neighbours, x, floorY - 1, z).id;
          if (lookup[below]?.name !== 'brine') break;
          floorY -= 1;
        }
        const columnDepth = y - floorY + 1;
        const sky = (chunk.skyLight?.[index] ?? 15) / 15;
        const block = (chunk.blockLight?.[index] ?? 0) / 15;

        for (const face of FACES) {
          const neighbourSample = sampleAt(
            chunk,
            neighbours,
            x + face.normal[0],
            y + face.normal[1],
            z + face.normal[2],
          );
          if (neighbourSample.id === id) continue;
          const neighbourDefinition = lookup[neighbourSample.id];
          if (neighbourDefinition && isOpaque(neighbourDefinition)) continue;

          const axis = face.normal[0] !== 0 ? 0 : face.normal[1] !== 0 ? 1 : 2;
          const blockPosition = [x, y, z] as [number, number, number];
          const base = waterVertexCount;
          for (let corner = 0; corner < 4; corner += 1) {
            const cornerU = face.cornerU[corner] ?? 0;
            const cornerV = face.cornerV[corner] ?? 0;
            const position: [number, number, number] = [x, y, z];
            position[axis] = blockPosition[axis] + face.fixed;
            position[face.uAxis] = blockPosition[face.uAxis] + cornerU;
            position[face.vAxis] = blockPosition[face.vAxis] + cornerV;
            waterPositions.push(position[0], position[1], position[2]);
            waterNormals.push(face.normal[0], face.normal[1], face.normal[2]);
            waterUvs.push(face.uv[corner]?.[0] ?? 0, face.uv[corner]?.[1] ?? 0);
            waterSky.push(sky);
            waterBlock.push(block);
            waterDepths.push(columnDepth);
            waterVertexCount += 1;
            waterMin.x = Math.min(waterMin.x, position[0]);
            waterMin.y = Math.min(waterMin.y, position[1]);
            waterMin.z = Math.min(waterMin.z, position[2]);
            waterMax.x = Math.max(waterMax.x, position[0]);
            waterMax.y = Math.max(waterMax.y, position[1]);
            waterMax.z = Math.max(waterMax.z, position[2]);
          }
          waterIndices.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      }
    }
  }

  const triangleCount = indices.length / 3;
  const bounds = vertexCount === 0
    ? { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } }
    : { min, max };
  const waterTriangleCount = waterIndices.length / 3;
  const waterBounds: MeshBounds = waterVertexCount === 0
    ? { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } }
    : { min: waterMin, max: waterMax };

  return {
    cx: chunk.cx,
    cy: chunk.cy,
    cz: chunk.cz,
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    ao: new Float32Array(aoValues),
    light: new Float32Array(lightValues),
    skyLight: new Float32Array(skyValues),
    blockLight: new Float32Array(blockValues),
    sway: new Float32Array(swayValues),
    roughness: new Float32Array(roughValues),
    specular: new Float32Array(specValues),
    tiles: new Float32Array(tileValues),
    layers: new Uint16Array(layers),
    indices: new Uint32Array(indices),
    vertexCount,
    triangleCount,
    bounds,
    water: waterTriangleCount > 0
      ? {
          positions: new Float32Array(waterPositions),
          normals: new Float32Array(waterNormals),
          uvs: new Float32Array(waterUvs),
          skyLight: new Float32Array(waterSky),
          blockLight: new Float32Array(waterBlock),
          depths: new Float32Array(waterDepths),
          indices: new Uint32Array(waterIndices),
          vertexCount: waterVertexCount,
          triangleCount: waterTriangleCount,
          bounds: waterBounds,
        }
      : undefined,
  };
}
