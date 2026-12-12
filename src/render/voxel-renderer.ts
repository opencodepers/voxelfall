/**
 * VOXELFALL renderer, phase 3.
 *
 * A custom terrain material with cascaded sun shadows, a separate sorted
 * translucent water pass, an atmospheric sky, petals, selection and a post
 * chain (SSAO, god rays, bloom, grade, tone mapping, FXAA/TAA). Quality presets
 * and four shader packs change everything live through uniforms and pass flags.
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js';
import { TAARenderPass } from 'three/examples/jsm/postprocessing/TAARenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { hexToRgb, PALETTE } from '../art/palette';
import {
  CHUNK_SIZE,
  chunkKey,
  type AntialiasMode,
  type BlockSelection,
  type ChunkHandle,
  type ChunkMesh,
  type ChunkMeshWater,
  type EntityRenderState,
  type MobRenderState,
  type QualityPreset,
  type RenderFrame,
  type Renderer,
  type RendererDeps,
  type RendererInfo,
  type RendererInitOptions,
  type ShaderPackId,
  type TextureAtlasSource,
} from '../contracts';
import { animateMobModel, createMobModel, disposeMobModel } from './mob-models';
import { FlameLayer } from './flame-layer';
import { GodRaysShader, GradeShader } from './shaders/grade-shader';
import { PETAL_FRAGMENT_SHADER, PETAL_VERTEX_SHADER } from './shaders/petal-shader';
import { SKY_FRAGMENT_SHADER, SKY_VERTEX_SHADER } from './shaders/sky-shader';
import { TERRAIN_FRAGMENT_SHADER, TERRAIN_VERTEX_SHADER } from './shaders/terrain-shader';
import { WATER_FRAGMENT_SHADER, WATER_VERTEX_SHADER } from './shaders/water-shader';
import { ShadowCascades } from './shadows';
import { skyColours } from './sky-palette';
import { qualityConfig, type QualityConfig } from './quality';
import { mergeRegion, regionKey, regionOrigin, type RegionChunk } from './region-batcher';
import { resolveShaderPack, type ShaderPackDefinition } from './shader-packs';

interface AtlasMipLike {
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
}

/** The mesh data of one chunk, kept so its region can be merged again. */
interface StoredChunk {
  readonly handle: ChunkHandle;
  readonly mesh: ChunkMesh;
  readonly cx: number;
  readonly cz: number;
}

/** One merged draw for the opaque layer and one for the water layer. */
interface StoredRegion {
  readonly opaque: THREE.Mesh | null;
  readonly water: THREE.Mesh | null;
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export class VoxelRenderer implements Renderer {
  /** True while a capture tool has asked for the block overlay to stay hidden. */
  private selectionHidden = false;
  /** The campfire flame, made on the first frame that has a fire. */
  private flameLayer: FlameLayer | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(70, 1, 0.09, 420);
  private readonly chunkRoot = new THREE.Group();
  private readonly chunks = new Map<string, StoredChunk>();
  private readonly regions = new Map<string, StoredRegion>();
  private readonly dirtyRegions = new Set<string>();
  private readonly mobRoot = new THREE.Group();
  private readonly mobViews = new Map<number, { kind: MobRenderState['kind']; group: THREE.Group }>();
  private readonly entityRoot = new THREE.Group();
  private readonly entityViews = new Map<number, { group: THREE.Group; itemId: string }>();
  private readonly entityMaterials = new Map<string, THREE.MeshBasicMaterial>();
  private entityGeometry: THREE.BoxGeometry | null = null;

  private renderer: THREE.WebGLRenderer | null = null;
  private material: THREE.ShaderMaterial | null = null;
  private waterMaterial: THREE.ShaderMaterial | null = null;
  private atlasTexture: THREE.DataTexture | null = null;
  /** Atlas in use. Swapped by the texture pack picker without a remesh. */
  private atlasSource: (TextureAtlasSource & { mipmaps?: readonly AtlasMipLike[] }) | null = null;
  private emptyShadowTexture: THREE.DataTexture | null = null;

  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private taaPass: TAARenderPass | null = null;
  private ssaoPass: SSAOPass | null = null;
  private godPass: ShaderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  /** The ember block the plume sits on, for the campfire light. */
  private fireSpot: { x: number; y: number; z: number } | null = null;
  /** Smoke colours: cold grey at the top, ember at the base of the fire. */
  private readonly smokeBase = new THREE.Color(PALETTE.fog);
  private readonly smokeWarm = new THREE.Color(PALETTE.ember);
  private gradePass: ShaderPass | null = null;
  private fxaaPass: ShaderPass | null = null;

  private sky: THREE.Mesh | null = null;
  private skyMaterial: THREE.ShaderMaterial | null = null;
  private selectionGroup: THREE.Group | null = null;
  private targetOutline: THREE.LineSegments | null = null;
  private placementOutline: THREE.LineSegments | null = null;
  private crackMesh: THREE.Mesh | null = null;
  private crackTexture: THREE.DataTexture | null = null;
  private petals: THREE.Points | null = null;
  private petalPositions: Float32Array | null = null;
  private petalMaterial: THREE.ShaderMaterial | null = null;

  private shadowSystem: ShadowCascades | null = null;

  private readonly sunDirection = new THREE.Vector3(0.4, 0.8, 0.3);
  private readonly moonDirection = new THREE.Vector3(-0.4, -0.8, -0.3);
  private readonly zenithColor = new THREE.Color();
  private readonly horizonColor = new THREE.Color();
  private readonly sunColor = new THREE.Color();
  private readonly ambientColor = new THREE.Color();
  private readonly cloudColor = new THREE.Color();
  private readonly waterSkyColor = new THREE.Color();
  private readonly underwaterColor = new THREE.Color(PALETTE.waterDeep);
  private readonly underwaterGradeColor = new THREE.Color();
  private readonly sunScreen = new THREE.Vector2(0.5, 0.5);

  private qualityPreset: QualityPreset = 'high';
  private config: QualityConfig = qualityConfig('high');
  private shaderPackId: ShaderPackId = 'stylized';
  private pack: ShaderPackDefinition = resolveShaderPack('stylized');
  private antialiasMode: AntialiasMode = 'fxaa';
  private ssaoOverride: boolean | null = null;
  private underwater = false;
  private width = 1;
  private height = 1;
  private requestedPixelRatio = 1;
  private triangleSum = 0;
  private waterTriangleSum = 0;
  private fps = 0;
  private initialized = false;
  private elapsed = 0;
  private currentTimeOfDay = 0.7;
  private readonly lastCameraPosition = new THREE.Vector3();
  private readonly lastCameraQuaternion = new THREE.Quaternion();

  constructor(private readonly deps: RendererDeps) {}

  get quality(): QualityPreset {
    return this.qualityPreset;
  }

  get shaderPack(): ShaderPackId {
    return this.shaderPackId;
  }

  get info(): RendererInfo {
    return {
      fps: this.fps,
      frameMs: this.fps > 0 ? 1000 / this.fps : 0,
      drawCalls: this.regions.size * 2 + (this.config.godrays ? 4 : 3),
      triangles: this.triangleSum + this.waterTriangleSum,
      chunksVisible: this.chunks.size,
    };
  }

  async init(canvas: HTMLCanvasElement, options: RendererInitOptions = {}): Promise<void> {
    if (this.initialized) throw new Error('Renderer is already initialized.');

    const context = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
    if (!context) {
      throw new Error('VOXELFALL needs WebGL2. This browser or device did not provide a WebGL2 context.');
    }

    const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: false });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.setClearColor(new THREE.Color(PALETTE.skyLow), 1);
    this.renderer = renderer;

    this.scene.background = new THREE.Color(PALETTE.skyLow);
    this.chunkRoot.name = 'chunks';
    this.scene.add(this.chunkRoot);
    this.mobRoot.name = 'mobs';
    this.entityRoot.name = 'entities';
    this.scene.add(this.mobRoot, this.entityRoot);
    this.entityGeometry = new THREE.BoxGeometry(0.34, 0.34, 0.34);

    this.width = Math.max(1, canvas.clientWidth || canvas.width || 1);
    this.height = Math.max(1, canvas.clientHeight || canvas.height || 1);
    this.qualityPreset = options.quality ?? 'high';
    this.config = qualityConfig(this.qualityPreset);
    this.shaderPackId = options.shaderPack ?? 'stylized';
    this.pack = resolveShaderPack(this.shaderPackId);
    this.antialiasMode = 'fxaa';

    const deep = hexToRgb(PALETTE.waterDeep);
    this.underwaterGradeColor.setRGB(deep.r / 255, deep.g / 255, deep.b / 255);
    this.atlasTexture = this.createAtlasTexture();
    this.emptyShadowTexture = this.createEmptyShadowTexture();
    this.material = this.createTerrainMaterial(this.atlasTexture);
    this.waterMaterial = this.createWaterMaterial();
    this.shadowSystem = new ShadowCascades(renderer, this.scene);

    this.createSky();
    this.createSelection();
    this.createPetals();
    this.createComposer();
    this.applyShaderPack(this.shaderPackId);
    this.applyQuality();
    this.initialized = true;

    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.resize(this.width, this.height, options.pixelRatio);
    this.updateEnvironment(0.7, 0);
  }

  /**
   * Swap the block atlas, for the texture pack picker. Every atlas carries the
   * same 58 cells in the same order, so chunk meshes keep their tile indices
   * and nothing needs a remesh.
   */
  setAtlas(source: TextureAtlasSource & { mipmaps?: readonly AtlasMipLike[] }): void {
    this.atlasSource = source;
    const material = this.material;
    const previous = this.atlasTexture;
    if (!material || !previous) return;
    const texture = this.createAtlasTexture();
    this.atlasTexture = texture;

    const uniforms = material.uniforms;
    const assign = (name: string, value: unknown): void => {
      const entry = uniforms[name];
      if (entry) entry.value = value;
    };
    assign('uAtlas', texture);
    assign('uAtlasWidth', source.width);
    assign('uAtlasHeight', source.height);
    assign('uAtlasCell', source.tileSize + source.padding * 2);
    assign('uAtlasPad', source.padding);
    assign('uAtlasTile', source.tileSize);
    assign('uAtlasColumns', source.columns);
    material.needsUpdate = true;
    previous.dispose();
  }

  resize(width: number, height: number, pixelRatio?: number): void {
    if (!this.renderer) return;
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));
    if (pixelRatio !== undefined && pixelRatio > 0) this.requestedPixelRatio = pixelRatio;

    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.applySize();
  }

  /** Show the campfire plume over an ember block, or hide it with null. */
  setFlamePlume(spot: { x: number; y: number; z: number } | null): void {
    if (!this.flameLayer) this.flameLayer = new FlameLayer(this.scene);
    this.flameLayer.show(spot);
    // The same spot drives the campfire point light in the terrain shader.
    this.fireSpot = spot;
  }

  renderFrame(frame: RenderFrame): void {
    if (!this.flameLayer) this.flameLayer = new FlameLayer(this.scene);
    this.flameLayer.update(frame.dt, this.camera);

    if (!this.renderer) return;
    this.elapsed = frame.elapsed;

    this.camera.fov = frame.camera.fov;
    this.camera.near = frame.camera.near;
    this.camera.far = frame.camera.far;
    this.camera.position.set(frame.camera.position.x, frame.camera.position.y, frame.camera.position.z);
    this.camera.lookAt(frame.camera.target.x, frame.camera.target.y, frame.camera.target.z);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();

    this.updateEnvironment(frame.timeOfDay ?? 0.7, frame.elapsed);
    this.setUnderwater(Boolean(frame.underwater));

    if (this.sky) this.sky.position.copy(this.camera.position);
    this.flushRegions();
    this.updatePetals(frame.dt, Boolean(frame.cherryBlossom));
    this.updateWaterOrder();
    this.updateGodRays();

    if (this.shadowSystem) {
      const shouldCast = this.shadowSystem.active && this.sunDirection.y > 0.015 && this.chunks.size > 0;
      if (shouldCast) this.shadowSystem.update(this.camera, this.sunDirection);
      this.updateShadowUniforms(shouldCast);
    }

    const moved =
      this.lastCameraPosition.distanceToSquared(this.camera.position) > 0.0004 ||
      this.lastCameraQuaternion.angleTo(this.camera.quaternion) > 0.0012;
    this.lastCameraPosition.copy(this.camera.position);
    this.lastCameraQuaternion.copy(this.camera.quaternion);

    if (this.taaPass) {
      this.taaPass.accumulate = this.antialiasMode === 'taa' && !moved;
    }

    if (this.composer) {
      this.composer.render(frame.dt);
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    const dt = Math.max(frame.dt, 0.0001);
    const instant = 1 / dt;
    this.fps = this.fps === 0 ? instant : this.fps * 0.88 + instant * 0.12;
    this.updateFrameUniforms();
  }

  setQualityPreset(preset: QualityPreset): void {
    this.qualityPreset = preset;
    this.config = qualityConfig(preset);
    this.applyQuality();
  }

  setShaderPack(pack: ShaderPackId): void {
    this.shaderPackId = pack;
    this.pack = resolveShaderPack(pack);
    this.applyShaderPack(pack);
  }

  setAntialias(mode: AntialiasMode): void {
    this.antialiasMode = mode;
    this.applyPostChain();
  }

  setSSAO(enabled: boolean): void {
    this.ssaoOverride = enabled;
    this.applyPostChain();
  }

  setMobs(mobs: readonly MobRenderState[]): void {
    const seen = new Set<number>();
    for (const mob of mobs) {
      seen.add(mob.id);
      let view = this.mobViews.get(mob.id);
      if (!view || view.kind !== mob.kind) {
        if (view) {
          this.mobRoot.remove(view.group);
          disposeMobModel(view.group);
        }
        const group = createMobModel(mob.kind);
        this.mobRoot.add(group);
        view = { kind: mob.kind, group };
        this.mobViews.set(mob.id, view);
      }
      view.group.position.set(mob.position.x, mob.position.y, mob.position.z);
      view.group.rotation.y = mob.yaw;
      // A smoke puff takes the fire's warm light: full warmth at the base,
      // greyer as it rises, and gone past eight blocks. Every puff owns its
      // own material, so one colour per puff is free and adds no pass.
      const fire = this.fireSpot;
      if (fire && (mob.kind as string) === 'particle:fog') {
        const dx = mob.position.x - (fire.x + 0.5);
        const dy = mob.position.y - (fire.y + 1);
        const dz = mob.position.z - (fire.z + 0.5);
        const distance = Math.hypot(dx, dy, dz);
        const falloff = Math.max(0, 1 - Math.max(0, distance - 1.5) / 6.5);
        const low = Math.max(0, 1 - Math.max(0, dy) / 3);
        const material = (view.group.children[0] as THREE.Mesh | undefined)?.material;
        if (material instanceof THREE.MeshBasicMaterial) {
          material.color.copy(this.smokeBase).lerp(this.smokeWarm, falloff * low);
        }
      }
      const flash = mob.flash ?? 0;
      view.group.scale.setScalar(1 + flash * 0.08);
      animateMobModel(view.group, mob.kind, this.elapsed, true);
    }
    for (const [id, view] of this.mobViews) {
      if (seen.has(id)) continue;
      this.mobRoot.remove(view.group);
      disposeMobModel(view.group);
      this.mobViews.delete(id);
    }
  }

  setEntities(entities: readonly EntityRenderState[]): void {
    const seen = new Set<number>();
    for (const entity of entities) {
      seen.add(entity.id);
      let view = this.entityViews.get(entity.id);
      if (!view || view.itemId !== entity.itemId) {
        if (view) {
          this.entityRoot.remove(view.group);
          view.group.clear();
        }
        const group = new THREE.Group();
        const material = this.entityMaterial(entity.itemId);
        if (this.entityGeometry && material) {
          const mesh = new THREE.Mesh(this.entityGeometry, material);
          group.add(mesh);
        }
        this.entityRoot.add(group);
        view = { group, itemId: entity.itemId };
        this.entityViews.set(entity.id, view);
      }
      view.group.position.set(entity.position.x, entity.position.y, entity.position.z);
      view.group.rotation.y = entity.yaw;
    }
    for (const [id, view] of this.entityViews) {
      if (seen.has(id)) continue;
      this.entityRoot.remove(view.group);
      view.group.clear();
      this.entityViews.delete(id);
    }
  }

  private entityMaterial(itemId: string): THREE.MeshBasicMaterial | null {
    const cached = this.entityMaterials.get(itemId);
    if (cached) return cached;
    const keys = ['ember', 'sunGold', 'leaf', 'skyLow', 'blossom', 'stoneLight', 'paper', 'mist'] as const;
    let hash = 0;
    for (let index = 0; index < itemId.length; index += 1) hash = (hash * 31 + itemId.charCodeAt(index)) >>> 0;
    const key = keys[hash % keys.length] ?? 'paper';
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(PALETTE[key]) });
    this.entityMaterials.set(itemId, material);
    return material;
  }

  /**
   * Capture switch. Off by default, so play keeps the aimed-block wireframe and
   * the hover outline exactly as before; a capture tool turns it on and takes
   * the whole overlay out of the frame.
   */
  setBlockSelectionVisible(visible: boolean): void {
    this.selectionHidden = !visible;
    if (!visible && this.selectionGroup) this.selectionGroup.visible = false;
  }

  setBlockSelection(selection: BlockSelection | null): void {
    const group = this.selectionGroup;
    if (!group || !this.targetOutline || !this.placementOutline || !this.crackMesh) return;

    group.visible = !this.selectionHidden && Boolean(selection);
    if (!selection || this.selectionHidden) return;

    const target = selection.target;
    const placement = selection.placement;
    this.targetOutline.visible = Boolean(target);
    if (target) this.targetOutline.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);

    this.placementOutline.visible = Boolean(placement);
    if (placement) this.placementOutline.position.set(placement.x + 0.5, placement.y + 0.5, placement.z + 0.5);

    const mining = selection.mining;
    this.crackMesh.visible = Boolean(target && mining > 0.02);
    if (target && mining > 0.02) {
      this.crackMesh.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
      const stage = Math.min(4, Math.floor(mining * 5));
      if (this.crackTexture) {
        this.crackTexture.offset.y = stage * 0.2;
        this.crackTexture.repeat.set(1, 0.2);
      }
    }
  }

  /**
   * Keeps the chunk data and marks its region for a merge. No mesh goes into
   * the scene here: the region holds one merged buffer for the whole 4x4 group
   * of chunks, so the draw call count follows regions instead of chunks.
   */
  uploadChunk(mesh: ChunkMesh): ChunkHandle {
    if (!this.material) throw new Error('Renderer is not initialized.');
    const id = chunkKey(mesh.cx, mesh.cy, mesh.cz);
    const existing = this.chunks.get(id);
    if (existing) this.removeChunk(existing.handle);

    const waterTriangles = mesh.water?.triangleCount ?? 0;
    const handle: ChunkHandle = {
      id,
      position: {
        x: mesh.cx * CHUNK_SIZE,
        y: mesh.cy * CHUNK_SIZE,
        z: mesh.cz * CHUNK_SIZE,
      },
      triangleCount: mesh.triangleCount + waterTriangles,
    };
    this.chunks.set(id, { handle, mesh, cx: mesh.cx, cz: mesh.cz });
    this.triangleSum += mesh.triangleCount;
    this.waterTriangleSum += waterTriangles;
    this.dirtyRegions.add(regionKey(mesh.cx, mesh.cz));
    return handle;
  }

  removeChunk(handle: ChunkHandle): void {
    const stored = this.chunks.get(handle.id);
    if (!stored) return;
    this.triangleSum -= stored.mesh.triangleCount;
    this.waterTriangleSum -= stored.mesh.water?.triangleCount ?? 0;
    this.chunks.delete(handle.id);
    this.dirtyRegions.add(regionKey(stored.cx, stored.cz));
  }

  clearChunks(): void {
    this.chunks.clear();
    this.triangleSum = 0;
    this.waterTriangleSum = 0;
    for (const region of this.regions.values()) {
      if (region.opaque) {
        this.chunkRoot.remove(region.opaque);
        region.opaque.geometry.dispose();
      }
      if (region.water) {
        this.chunkRoot.remove(region.water);
        region.water.geometry.dispose();
      }
    }
    this.regions.clear();
    this.dirtyRegions.clear();
  }

  /** One geometry for a chunk's opaque layer, already moved to world height. */
  private buildChunkGeometry(mesh: ChunkMesh): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    // The chunk data is kept for the next rebuild, so the position array is
    // copied before it is moved. Translating it in place would walk the ground
    // away a little on every rebuild.
    geometry.setAttribute('position', new THREE.BufferAttribute(mesh.positions.slice(), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(mesh.uvs, 2));
    geometry.setAttribute('aAo', new THREE.BufferAttribute(mesh.ao, 1));
    geometry.setAttribute('aLight', new THREE.BufferAttribute(mesh.light, 1));
    geometry.setAttribute('aLayer', new THREE.BufferAttribute(mesh.layers, 1));
    const sky = mesh.skyLight ?? new Float32Array(mesh.vertexCount).fill(0.8);
    const block = mesh.blockLight ?? new Float32Array(mesh.vertexCount);
    const sway = mesh.sway ?? new Float32Array(mesh.vertexCount);
    const roughness = mesh.roughness ?? new Float32Array(mesh.vertexCount).fill(0.9);
    const specular = mesh.specular ?? new Float32Array(mesh.vertexCount).fill(0.03);
    const tiles = (mesh as { tiles?: Float32Array }).tiles ?? new Float32Array(mesh.vertexCount);
    geometry.setAttribute('aSky', new THREE.BufferAttribute(sky, 1));
    geometry.setAttribute('aTile', new THREE.BufferAttribute(tiles, 1));
    geometry.setAttribute('aBlock', new THREE.BufferAttribute(block, 1));
    geometry.setAttribute('aSway', new THREE.BufferAttribute(sway, 1));
    geometry.setAttribute('aRoughness', new THREE.BufferAttribute(roughness, 1));
    geometry.setAttribute('aSpecular', new THREE.BufferAttribute(specular, 1));
    geometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
    // The region sits at y = 0, so the chunk's own height is baked in here.
    geometry.translate(0, mesh.cy * CHUNK_SIZE, 0);
    return geometry;
  }

  /** One geometry for a chunk's water layer, already moved to world height. */
  private buildWaterGeometry(cy: number, water: ChunkMeshWater): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    // Copied for the same reason as the opaque layer: the merge moves it.
    geometry.setAttribute('position', new THREE.BufferAttribute(water.positions.slice(), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(water.normals, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(water.uvs, 2));
    geometry.setAttribute('aSky', new THREE.BufferAttribute(water.skyLight, 1));
    geometry.setAttribute('aBlock', new THREE.BufferAttribute(water.blockLight, 1));
    geometry.setAttribute('aDepth', new THREE.BufferAttribute(water.depths, 1));
    geometry.setIndex(new THREE.BufferAttribute(water.indices, 1));
    geometry.translate(0, cy * CHUNK_SIZE, 0);
    return geometry;
  }

  /**
   * Rebuilds the regions that changed since the last frame. Every chunk of a
   * dirty region is turned into a geometry, merged with its neighbours, and
   * drawn as one mesh. Three culls each region on its own bounds.
   */
  private flushRegions(): void {
    if (this.dirtyRegions.size === 0) return;
    const material = this.material;
    const waterMaterial = this.waterMaterial;

    for (const key of this.dirtyRegions) {
      const previous = this.regions.get(key);
      if (previous) {
        if (previous.opaque) {
          this.chunkRoot.remove(previous.opaque);
          previous.opaque.geometry.dispose();
        }
        if (previous.water) {
          this.chunkRoot.remove(previous.water);
          previous.water.geometry.dispose();
        }
        this.regions.delete(key);
      }

      const opaqueEntries: RegionChunk[] = [];
      const waterEntries: RegionChunk[] = [];
      let originX = 0;
      let originZ = 0;
      for (const stored of this.chunks.values()) {
        if (regionKey(stored.cx, stored.cz) !== key) continue;
        const origin = regionOrigin(stored.cx, stored.cz);
        originX = origin.chunkX * CHUNK_SIZE;
        originZ = origin.chunkZ * CHUNK_SIZE;
        if (stored.mesh.triangleCount > 0) {
          opaqueEntries.push({
            cx: stored.cx,
            cz: stored.cz,
            geometry: this.buildChunkGeometry(stored.mesh),
          });
        }
        if (stored.mesh.water) {
          waterEntries.push({
            cx: stored.cx,
            cz: stored.cz,
            geometry: this.buildWaterGeometry(stored.mesh.cy, stored.mesh.water),
          });
        }
      }

      let opaqueMesh: THREE.Mesh | null = null;
      if (material && opaqueEntries.length > 0) {
        const geometry = mergeRegion(opaqueEntries, 'opaque');
        if (geometry) {
          opaqueMesh = new THREE.Mesh(geometry, material);
          opaqueMesh.position.set(originX, 0, originZ);
          opaqueMesh.matrixAutoUpdate = false;
          opaqueMesh.updateMatrix();
          opaqueMesh.name = `region:${key}`;
          opaqueMesh.layers.enable(1);
          this.chunkRoot.add(opaqueMesh);
        }
      }

      let waterMesh: THREE.Mesh | null = null;
      if (waterMaterial && waterEntries.length > 0) {
        const geometry = mergeRegion(waterEntries, 'water');
        if (geometry) {
          waterMesh = new THREE.Mesh(geometry, waterMaterial);
          waterMesh.position.set(originX, 0, originZ);
          waterMesh.matrixAutoUpdate = false;
          waterMesh.updateMatrix();
          waterMesh.name = `region-water:${key}`;
          waterMesh.renderOrder = 1;
          this.chunkRoot.add(waterMesh);
        }
      }

      if (opaqueMesh || waterMesh) this.regions.set(key, { opaque: opaqueMesh, water: waterMesh });
      // New or changed terrain must reach the shadow map once, or a block
      // placed or mined after the last shadow render casts no shadow.
      this.shadowSystem?.invalidate();
    }
    this.dirtyRegions.clear();
  }

  dispose(): void {
    this.clearChunks();
    for (const view of this.mobViews.values()) disposeMobModel(view.group);
    this.mobViews.clear();
    this.mobRoot.clear();
    this.entityViews.clear();
    this.entityRoot.clear();
    this.entityGeometry?.dispose();
    this.entityGeometry = null;
    for (const material of this.entityMaterials.values()) material.dispose();
    this.entityMaterials.clear();
    this.shadowSystem?.dispose();
    this.shadowSystem = null;
    this.composer?.dispose();
    this.composer = null;
    this.renderPass = null;
    this.taaPass = null;
    this.ssaoPass = null;
    this.godPass = null;
    this.bloomPass = null;
    this.gradePass = null;
    this.fxaaPass = null;
    this.material?.dispose();
    this.material = null;
    this.waterMaterial?.dispose();
    this.waterMaterial = null;
    this.atlasTexture?.dispose();
    this.atlasTexture = null;
    this.emptyShadowTexture?.dispose();
    this.emptyShadowTexture = null;
    this.skyMaterial?.dispose();
    this.skyMaterial = null;
    if (this.sky) this.sky.geometry.dispose();
    this.sky = null;
    this.crackTexture?.dispose();
    this.crackTexture = null;
    this.crackMesh?.geometry.dispose();
    (this.crackMesh?.material as THREE.Material | undefined)?.dispose();
    this.crackMesh = null;
    (this.targetOutline?.material as THREE.Material | undefined)?.dispose();
    (this.placementOutline?.material as THREE.Material | undefined)?.dispose();
    if (this.petals) this.petals.geometry.dispose();
    this.petalMaterial?.dispose();
    this.petalMaterial = null;
    this.petals = null;
    this.renderer?.dispose();
    this.renderer = null;
    this.initialized = false;
  }

  // -------------------------------------------------------------------------
  // Setup
  // -------------------------------------------------------------------------

  private createAtlasTexture(): THREE.DataTexture {
    const atlas = this.atlasSource ?? this.deps.atlas;
    const texture = new THREE.DataTexture(
      atlas.imageData,
      atlas.width,
      atlas.height,
      THREE.RGBAFormat,
      THREE.UnsignedByteType,
    );
    texture.name = 'voxel-atlas';
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    // Trilinear filtering over the atlas mip chain. src/art/atlas.ts builds the
    // chain cell by cell, so no neighbouring tile can reach an edge.
    const mipmaps = (atlas as { mipmaps?: readonly { data: Uint8Array; width: number; height: number }[] }).mipmaps;
    texture.minFilter = mipmaps && mipmaps.length > 0
      ? THREE.LinearMipmapLinearFilter
      : THREE.NearestFilter;
    texture.generateMipmaps = false;
    if (mipmaps && mipmaps.length > 0) {
      texture.mipmaps = [
        { data: atlas.imageData, width: atlas.width, height: atlas.height },
        ...mipmaps.map((level) => ({ data: level.data, width: level.width, height: level.height })),
      ];
    }
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.flipY = false;
    texture.needsUpdate = true;
    return texture;
  }

  private createEmptyShadowTexture(): THREE.DataTexture {
    const texture = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    return texture;
  }

  private createTerrainMaterial(atlasTexture: THREE.DataTexture): THREE.ShaderMaterial {
    const atlas = this.atlasSource ?? this.deps.atlas;
    return new THREE.ShaderMaterial({
      name: 'terrain',
      uniforms: {
        uAtlas: { value: atlasTexture },
        uAtlasWidth: { value: atlas.width },
        uAtlasHeight: { value: atlas.height },
        uAtlasCell: { value: atlas.tileSize + atlas.padding * 2 },
        uAtlasPad: { value: atlas.padding },
        uAtlasTile: { value: atlas.tileSize },
        uAtlasColumns: { value: atlas.columns },
        uSunDir: { value: this.sunDirection },
        uSunColor: { value: new THREE.Color(PALETTE.paper) },
        uAmbient: { value: new THREE.Color(PALETTE.mist) },
        uTorchColor: { value: new THREE.Color(PALETTE.torch) },
        uFireColor: { value: new THREE.Color(PALETTE.ember) },
        uFirePos: { value: new THREE.Vector3() },
        uFirePower: { value: 0 },
        uGlowColor: { value: new THREE.Color(PALETTE.sunGold) },
        uFogColor: { value: new THREE.Color(PALETTE.skyLow) },
        uWaterFogColor: { value: new THREE.Color(PALETTE.waterDeep) },
        uFogNear: { value: this.config.fogNear },
        uFogFar: { value: this.config.fogFar },
        uUnderwater: { value: 0 },
        uSaturation: { value: this.pack.saturation },
        uContrast: { value: this.pack.contrast },
        uPosterize: { value: this.pack.posterize },
        uPackStyle: { value: this.pack.style },
        uEmissive: { value: 2.4 },
        uTime: { value: 0 },
        uWind: { value: this.config.sway * this.pack.wind },
        uShadow0: { value: this.emptyShadowTexture },
        uShadow1: { value: this.emptyShadowTexture },
        uShadow2: { value: this.emptyShadowTexture },
        uShadowMatrix0: { value: new THREE.Matrix4() },
        uShadowMatrix1: { value: new THREE.Matrix4() },
        uShadowMatrix2: { value: new THREE.Matrix4() },
        uShadowSplit0: { value: 18 },
        uShadowSplit1: { value: 40 },
        uShadowCascadeCount: { value: 0 },
        uShadowStrength: { value: 0 },
        uShadowTexel: { value: 1 / 1024 },
        uShadowBias: { value: 0.0006 },
      },
      vertexShader: TERRAIN_VERTEX_SHADER,
      fragmentShader: TERRAIN_FRAGMENT_SHADER,
      side: THREE.FrontSide,
      transparent: false,
      depthWrite: true,
    });
  }

  private createWaterMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      name: 'water',
      uniforms: {
        uTime: { value: 0 },
        uWave: { value: this.pack.waterWave },
        uWaterQuality: { value: this.config.waterQuality },
        uSunDir: { value: this.sunDirection },
        uSunColor: { value: new THREE.Color(PALETTE.paper) },
        uAmbient: { value: new THREE.Color(PALETTE.mist) },
        uShallow: { value: new THREE.Color(PALETTE[this.pack.shallow]) },
        uMid: { value: new THREE.Color(PALETTE[this.pack.mid]) },
        uDeep: { value: new THREE.Color(PALETTE[this.pack.deep]) },
        uFoam: { value: new THREE.Color(PALETTE[this.pack.foam]) },
        uSkyColor: { value: new THREE.Color(PALETTE.skyLow) },
        uFogColor: { value: new THREE.Color(PALETTE.skyLow) },
        uTorchColor: { value: new THREE.Color(PALETTE.torch) },
        uFogNear: { value: this.config.fogNear },
        uFogFar: { value: this.config.fogFar },
        uUnderwater: { value: 0 },
        uClarity: { value: this.pack.waterClarity },
        uReflection: { value: this.pack.reflection },
        uPackStyle: { value: this.pack.style },
        uPosterize: { value: this.pack.posterize },
        uSaturation: { value: this.pack.saturation },
      },
      vertexShader: WATER_VERTEX_SHADER,
      fragmentShader: WATER_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
  }

  private createSky(): void {
    const material = new THREE.ShaderMaterial({
      name: 'sky',
      uniforms: {
        uZenith: { value: new THREE.Color(PALETTE.skyTop) },
        uHorizon: { value: new THREE.Color(PALETTE.skyLow) },
        uSunColor: { value: new THREE.Color(PALETTE.paper) },
        uCloudColor: { value: new THREE.Color(PALETTE.paper) },
        uStarColor: { value: new THREE.Color(PALETTE.paper) },
        uMoonColor: { value: new THREE.Color(PALETTE.chalk) },
        uSunDir: { value: this.sunDirection },
        uMoonDir: { value: this.moonDirection },
        uNight: { value: 0 },
        uSunset: { value: 0 },
        uTime: { value: 0 },
        uStyle: { value: this.pack.style },
        uCloudCover: { value: this.pack.cloudCover },
        uCloudSpeed: { value: this.pack.cloudSpeed },
        uVividness: { value: this.pack.skyVividness },
      },
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(300, 40, 22), material);
    mesh.name = 'sky';
    mesh.frustumCulled = false;
    mesh.renderOrder = -1000;
    this.scene.add(mesh);
    this.sky = mesh;
    this.skyMaterial = material;
  }

  private createSelection(): void {
    const group = new THREE.Group();
    group.name = 'block-selection';
    group.visible = false;

    const box = new THREE.BoxGeometry(1.006, 1.006, 1.006);
    const edges = new THREE.EdgesGeometry(box);
    box.dispose();

    const targetMaterial = new THREE.LineBasicMaterial({
      color: new THREE.Color(PALETTE.paper),
      transparent: true,
      opacity: 0.85,
    });
    const placementMaterial = new THREE.LineBasicMaterial({
      color: new THREE.Color(PALETTE.ember),
      transparent: true,
      opacity: 0.9,
    });

    const target = new THREE.LineSegments(edges, targetMaterial);
    target.visible = false;
    target.renderOrder = 3;
    const placement = new THREE.LineSegments(edges, placementMaterial);
    placement.visible = false;
    placement.renderOrder = 3;

    this.crackTexture = this.createCrackTexture();
    const crackMaterial = new THREE.MeshBasicMaterial({
      map: this.crackTexture,
      transparent: true,
      depthWrite: false,
      alphaTest: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const crack = new THREE.Mesh(new THREE.BoxGeometry(1.008, 1.008, 1.008), crackMaterial);
    crack.visible = false;
    crack.renderOrder = 2;

    group.add(target, placement, crack);
    this.scene.add(group);
    this.selectionGroup = group;
    this.targetOutline = target;
    this.placementOutline = placement;
    this.crackMesh = crack;
  }

  private createPetals(): void {
    const count = 150;
    const positions = new Float32Array(count * 3);
    const rand = mulberry32(9137);
    for (let index = 0; index < count; index += 1) {
      positions[index * 3] = (rand() - 0.5) * 26;
      positions[index * 3 + 1] = rand() * 14 - 5;
      positions[index * 3 + 2] = (rand() - 0.5) * 26;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.ShaderMaterial({
      name: 'petals',
      uniforms: {
        uColor: { value: new THREE.Color(PALETTE.petal) },
        uSize: { value: 0.11 },
      },
      vertexShader: PETAL_VERTEX_SHADER,
      fragmentShader: PETAL_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
    });
    const points = new THREE.Points(geometry, material);
    points.name = 'petals';
    points.frustumCulled = false;
    points.visible = false;
    this.scene.add(points);
    this.petals = points;
    this.petalPositions = positions;
    this.petalMaterial = material;
  }

  private createCrackTexture(): THREE.DataTexture {
    const width = 16;
    const stages = 5;
    const height = 16 * stages;
    const data = new Uint8Array(width * height * 4);
    const rgb = hexToRgb(PALETTE.void);
    const rand = mulberry32(4242);

    for (let stage = 0; stage < stages; stage += 1) {
      const rays = 3 + stage * 2;
      for (let ray = 0; ray < rays; ray += 1) {
        const angle = rand() * Math.PI * 2;
        const length = 2.5 + stage * 1.4 + rand() * 2;
        for (let step = 0; step < length; step += 0.6) {
          const x = Math.round(8 + Math.cos(angle) * step + (rand() - 0.5) * 0.8);
          const y = Math.round(8 + Math.sin(angle) * step + (rand() - 0.5) * 0.8);
          if (x < 0 || x >= width || y < 0 || y >= 16) continue;
          const offset = ((x + (y + stage * 16) * width) * 4) | 0;
          data[offset] = rgb.r;
          data[offset + 1] = rgb.g;
          data[offset + 2] = rgb.b;
          data[offset + 3] = 170 + stage * 16;
        }
      }
    }

    const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    return texture;
  }

  private createComposer(): void {
    const renderer = this.renderer;
    if (!renderer || !this.material) return;

    const composer = new EffectComposer(renderer);
    const renderPass = new RenderPass(this.scene, this.camera);
    composer.addPass(renderPass);
    this.renderPass = renderPass;

    const taaPass = new TAARenderPass(this.scene, this.camera);
    taaPass.sampleLevel = 0;
    taaPass.accumulate = true;
    taaPass.enabled = false;
    taaPass.renderToScreen = false;
    composer.addPass(taaPass);
    this.taaPass = taaPass;

    const ssaoPass = new SSAOPass(this.scene, this.camera, this.width, this.height);
    ssaoPass.kernelRadius = 9;
    ssaoPass.minDistance = 0.002;
    ssaoPass.maxDistance = 0.14;
    ssaoPass.output = SSAOPass.OUTPUT.Default;
    ssaoPass.enabled = false;
    composer.addPass(ssaoPass);
    this.ssaoPass = ssaoPass;

    const godPass = new ShaderPass(GodRaysShader);
    godPass.enabled = false;
    if (godPass.uniforms['uSunScreen']) godPass.uniforms['uSunScreen'].value = new THREE.Vector2(0.5, 0.5);
    const godSunColor = godPass.uniforms['uSunColor'];
    if (godSunColor) godSunColor.value = new THREE.Color(PALETTE.paper);
    composer.addPass(godPass);
    this.godPass = godPass;

    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.width, this.height),
      this.config.bloomStrength,
      this.config.bloomRadius,
      0.78,
    );
    bloomPass.enabled = false;
    composer.addPass(bloomPass);
    this.bloomPass = bloomPass;

    // Tone map to display space first, then grade. Grading before ACES
    // desaturates the sunset and turns the whole sky pale.
    composer.addPass(new OutputPass());

    const gradePass = new ShaderPass(GradeShader);
    const resolutionUniform = gradePass.uniforms['uResolution'];
    if (resolutionUniform) resolutionUniform.value = new THREE.Vector2(this.width, this.height);
    const waterTint = gradePass.uniforms['uUnderwaterColor'];
    if (waterTint) {
      const rgb = hexToRgb(PALETTE.waterDeep);
      waterTint.value = new THREE.Color(rgb.r / 255, rgb.g / 255, rgb.b / 255);
    }
    const warmUniform = gradePass.uniforms['uWarmColor'];
    if (warmUniform) {
      const rgb = hexToRgb(PALETTE.emberDeep);
      warmUniform.value = new THREE.Vector3(rgb.r / 255, rgb.g / 255, rgb.b / 255);
    }
    composer.addPass(gradePass);
    this.gradePass = gradePass;

    const fxaaPass = new ShaderPass(FXAAShader);
    composer.addPass(fxaaPass);
    this.fxaaPass = fxaaPass;

    this.composer = composer;
    this.applySize();
  }

  // -------------------------------------------------------------------------
  // Live settings
  // -------------------------------------------------------------------------

  private applyQuality(): void {
    this.config = qualityConfig(this.qualityPreset);
    this.shadowSystem?.configure(this.config);
    this.applyPostChain();
    this.applySize();

    if (this.material) {
      const uniforms = this.material.uniforms;
      if (uniforms['uFogNear']) uniforms['uFogNear'].value = this.config.fogNear;
      if (uniforms['uFogFar']) uniforms['uFogFar'].value = this.config.fogFar;
      if (uniforms['uWind']) uniforms['uWind'].value = this.config.sway * this.pack.wind;
    }
    if (this.waterMaterial) {
      const uniforms = this.waterMaterial.uniforms;
      if (uniforms['uFogNear']) uniforms['uFogNear'].value = this.config.fogNear;
      if (uniforms['uFogFar']) uniforms['uFogFar'].value = this.config.fogFar;
      if (uniforms['uWaterQuality']) uniforms['uWaterQuality'].value = this.config.waterQuality;
    }
  }

  private applyShaderPack(packId: ShaderPackId): void {
    this.pack = resolveShaderPack(packId);

    if (this.material) {
      const uniforms = this.material.uniforms;
      if (uniforms['uSaturation']) uniforms['uSaturation'].value = this.pack.saturation;
      if (uniforms['uContrast']) uniforms['uContrast'].value = this.pack.contrast;
      if (uniforms['uPosterize']) uniforms['uPosterize'].value = this.pack.posterize;
      if (uniforms['uPackStyle']) uniforms['uPackStyle'].value = this.pack.style;
      if (uniforms['uWind']) uniforms['uWind'].value = this.config.sway * this.pack.wind;
    }
    if (this.waterMaterial) {
      const uniforms = this.waterMaterial.uniforms;
      (uniforms['uShallow']?.value as THREE.Color).set(PALETTE[this.pack.shallow]);
      (uniforms['uMid']?.value as THREE.Color).set(PALETTE[this.pack.mid]);
      (uniforms['uDeep']?.value as THREE.Color).set(PALETTE[this.pack.deep]);
      (uniforms['uFoam']?.value as THREE.Color).set(PALETTE[this.pack.foam]);
      if (uniforms['uClarity']) uniforms['uClarity'].value = this.pack.waterClarity;
      if (uniforms['uReflection']) uniforms['uReflection'].value = this.pack.reflection;
      if (uniforms['uPackStyle']) uniforms['uPackStyle'].value = this.pack.style;
      if (uniforms['uPosterize']) uniforms['uPosterize'].value = this.pack.posterize;
      if (uniforms['uSaturation']) uniforms['uSaturation'].value = this.pack.saturation;
      if (uniforms['uWave']) uniforms['uWave'].value = this.pack.waterWave;
    }
    if (this.skyMaterial) {
      const uniforms = this.skyMaterial.uniforms;
      if (uniforms['uStyle']) uniforms['uStyle'].value = this.pack.style;
      if (uniforms['uCloudCover']) uniforms['uCloudCover'].value = this.pack.cloudCover;
      if (uniforms['uCloudSpeed']) uniforms['uCloudSpeed'].value = this.pack.cloudSpeed;
      if (uniforms['uVividness']) uniforms['uVividness'].value = this.pack.skyVividness;
    }
    if (this.gradePass) {
      const uniforms = this.gradePass.uniforms;
      if (uniforms['uSaturation']) uniforms['uSaturation'].value = this.pack.saturation;
      if (uniforms['uContrast']) uniforms['uContrast'].value = this.pack.contrast;
      if (uniforms['uPosterize']) uniforms['uPosterize'].value = this.pack.posterize;
      if (uniforms['uPackStyle']) uniforms['uPackStyle'].value = this.pack.style;
    }

    this.applySize();
  }

  private applyPostChain(): void {
    if (!this.composer) return;
    const taa = this.antialiasMode === 'taa';
    const ssao = this.ssaoOverride ?? this.config.ssao;

    if (this.renderPass) this.renderPass.enabled = !taa;
    if (this.taaPass) this.taaPass.enabled = taa;
    if (this.ssaoPass) this.ssaoPass.enabled = ssao && !taa;
    if (this.godPass) this.godPass.enabled = this.config.godrays;
    if (this.fxaaPass) this.fxaaPass.enabled = !taa;

    if (this.bloomPass) {
      this.bloomPass.enabled = this.config.bloom;
      this.bloomPass.strength = this.config.bloomStrength;
      this.bloomPass.radius = this.config.bloomRadius;
      this.bloomPass.threshold = this.pack.style === 2 ? 1.6 : 1.5;
    }
    if (this.ssaoPass) this.ssaoPass.enabled = ssao && !taa;
  }

  private applySize(): void {
    if (!this.renderer) return;
    const ratio = Math.min(this.requestedPixelRatio || 1, this.config.pixelRatioCap) *
      this.config.renderScale *
      this.pack.pixelScale;

    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.width, this.height, false);

    if (this.composer) {
      this.composer.setPixelRatio(ratio);
      this.composer.setSize(this.width, this.height);
    }
    if (this.gradePass) {
      const resolutionUniform = this.gradePass.uniforms['uResolution'];
      if (resolutionUniform) {
        const value = resolutionUniform.value as THREE.Vector2;
        value.set(this.width, this.height);
      }
      const amount = this.gradePass.uniforms['uAmount'];
      if (amount) amount.value = this.config.dither + this.pack.dither;
    }
    if (this.fxaaPass) {
      const resolution = this.fxaaPass.uniforms['resolution'];
      if (resolution) {
        const value = resolution.value as THREE.Vector2;
        // Three's FXAAShader expects a texel size, not a pixel count.
        value.set(1 / Math.max(1, this.width * ratio), 1 / Math.max(1, this.height * ratio));
      }
    }
    if (this.ssaoPass) this.ssaoPass.setSize(this.width * ratio, this.height * ratio);
  }

  // -------------------------------------------------------------------------
  // Per-frame environment
  // -------------------------------------------------------------------------

  private updateEnvironment(timeOfDay: number, elapsed: number): void {
    this.currentTimeOfDay = timeOfDay;
    const angle = (timeOfDay - 0.25) * Math.PI * 2;
    this.sunDirection.set(Math.cos(angle) * 0.95, Math.sin(angle), 0.32).normalize();
    this.moonDirection.copy(this.sunDirection).multiplyScalar(-1);

    // Every time-of-day colour comes from the sky palette module.
    const palette = skyColours(this.sunDirection);
    const night = palette.night;
    const sunset = palette.sunset;

    this.zenithColor.copy(palette.zenith);
    this.horizonColor.copy(palette.horizon);
    this.sunColor.copy(palette.sun);
    this.ambientColor.copy(palette.ambient);
    this.cloudColor.copy(palette.cloud);
    this.waterSkyColor.copy(palette.waterSky);

    const background = this.underwater ? this.underwaterColor : this.horizonColor;
    if (this.scene.background instanceof THREE.Color) this.scene.background.copy(background);
    this.renderer?.setClearColor(background, 1);

    if (this.skyMaterial) {
      const uniforms = this.skyMaterial.uniforms;
      (uniforms['uZenith']?.value as THREE.Color | undefined)?.copy(this.zenithColor);
      (uniforms['uHorizon']?.value as THREE.Color | undefined)?.copy(this.horizonColor);
      (uniforms['uSunColor']?.value as THREE.Color | undefined)?.copy(this.sunColor);
      (uniforms['uCloudColor']?.value as THREE.Color | undefined)?.copy(this.cloudColor);
      (uniforms['uSunDir']?.value as THREE.Vector3 | undefined)?.copy(this.sunDirection);
      (uniforms['uMoonDir']?.value as THREE.Vector3 | undefined)?.copy(this.moonDirection);
      if (uniforms['uNight']) uniforms['uNight'].value = night;
      if (uniforms['uSunset']) uniforms['uSunset'].value = sunset;
      if (uniforms['uTime']) uniforms['uTime'].value = elapsed;
    }

    if (this.material) {
      const uniforms = this.material.uniforms;
      (uniforms['uSunDir']?.value as THREE.Vector3 | undefined)?.copy(this.sunDirection);
      (uniforms['uSunColor']?.value as THREE.Color | undefined)?.copy(this.sunColor);
      (uniforms['uAmbient']?.value as THREE.Color | undefined)?.copy(this.ambientColor);
      (uniforms['uFogColor']?.value as THREE.Color | undefined)?.copy(this.horizonColor);
      if (uniforms['uUnderwater']) uniforms['uUnderwater'].value = this.underwater ? 1 : 0;
      // The campfire: one warm point light with a slow flicker, strongest as
      // the sun goes down. No extra pass, so the frame cost stays flat.
      const fire = this.fireSpot;
      if (fire) {
        const flicker = 1 + 0.1 * Math.sin(elapsed * 1.9) + 0.035 * Math.sin(elapsed * 4.7);
        (uniforms['uFirePos']?.value as THREE.Vector3 | undefined)?.set(fire.x + 0.5, fire.y + 1, fire.z + 0.5);
        if (uniforms['uFirePower']) uniforms['uFirePower'].value = flicker * (0.35 + 0.65 * night);
      } else if (uniforms['uFirePower']) {
        uniforms['uFirePower'].value = 0;
      }
    }

    if (this.waterMaterial) {
      const uniforms = this.waterMaterial.uniforms;
      (uniforms['uSunDir']?.value as THREE.Vector3 | undefined)?.copy(this.sunDirection);
      (uniforms['uSunColor']?.value as THREE.Color | undefined)?.copy(this.sunColor);
      (uniforms['uAmbient']?.value as THREE.Color | undefined)?.copy(this.ambientColor);
      (uniforms['uSkyColor']?.value as THREE.Color | undefined)?.copy(this.waterSkyColor);
      (uniforms['uFogColor']?.value as THREE.Color | undefined)?.copy(
        this.underwater ? this.underwaterColor : this.horizonColor,
      );
      if (uniforms['uUnderwater']) uniforms['uUnderwater'].value = this.underwater ? 1 : 0;
      if (uniforms['uTime']) uniforms['uTime'].value = elapsed;
    }

    if (this.gradePass) {
      const uniforms = this.gradePass.uniforms;
      if (uniforms['uTime']) uniforms['uTime'].value = elapsed;
      if (uniforms['uUnderwater']) uniforms['uUnderwater'].value = this.underwater ? 1 : 0;
      const underwaterTint = uniforms['uUnderwaterColor'];
      if (underwaterTint) underwaterTint.value = this.underwaterGradeColor;
      if (uniforms['uWarmMix']) uniforms['uWarmMix'].value = sunset * 0.55;
    }

    if (this.petalMaterial) {
      const intensity = 0.6 + sunset * 0.4;
      (this.petalMaterial.uniforms['uColor']?.value as THREE.Color).set(PALETTE.blossomLight).multiplyScalar(intensity);
    }

    this.sky && (this.sky.visible = !this.underwater);
  }

  private setUnderwater(underwater: boolean): void {
    if (this.underwater === underwater) return;
    this.underwater = underwater;
    this.updateEnvironment(this.currentTimeOfDay, this.elapsed);
  }

  private updateShadowUniforms(casting: boolean): void {
    const material = this.material;
    if (!material || !this.shadowSystem) return;
    const uniforms = material.uniforms;
    const count = casting ? this.shadowSystem.cascadeCount : 0;
    const textures = this.shadowSystem.textures;
    if (uniforms['uShadow0']) uniforms['uShadow0'].value = textures[0] ?? this.emptyShadowTexture;
    if (uniforms['uShadow1']) uniforms['uShadow1'].value = textures[1] ?? this.emptyShadowTexture;
    if (uniforms['uShadow2']) uniforms['uShadow2'].value = textures[2] ?? this.emptyShadowTexture;
    (uniforms['uShadowMatrix0']?.value as THREE.Matrix4 | undefined)?.copy(this.shadowSystem.matrices[0]!);
    (uniforms['uShadowMatrix1']?.value as THREE.Matrix4 | undefined)?.copy(this.shadowSystem.matrices[1]!);
    (uniforms['uShadowMatrix2']?.value as THREE.Matrix4 | undefined)?.copy(this.shadowSystem.matrices[2]!);
    if (uniforms['uShadowSplit0']) uniforms['uShadowSplit0'].value = this.shadowSystem.splits[0] ?? 18;
    if (uniforms['uShadowSplit1']) uniforms['uShadowSplit1'].value = this.shadowSystem.splits[1] ?? 40;
    if (uniforms['uShadowCascadeCount']) uniforms['uShadowCascadeCount'].value = count;
    if (uniforms['uShadowStrength']) uniforms['uShadowStrength'].value = casting ? 0.82 : 0;
    if (uniforms['uShadowTexel']) {
      uniforms['uShadowTexel'].value = 1 / Math.max(1, this.shadowSystem.mapSizeValue);
    }
  }

  private updateFrameUniforms(): void {
    if (this.material?.uniforms['uTime']) this.material.uniforms['uTime'].value = this.elapsed;
    if (this.waterMaterial?.uniforms['uTime']) this.waterMaterial.uniforms['uTime'].value = this.elapsed;
  }

  private updateWaterOrder(): void {
    for (const region of this.regions.values()) {
      if (!region.water) continue;
      const distance = this.camera.position.distanceTo(region.water.position);
      region.water.renderOrder = 900 - Math.min(850, Math.round(distance));
    }
  }

  private updateGodRays(): void {
    if (!this.godPass) return;
    const uniforms = this.godPass.uniforms;
    const elevation = this.sunDirection.y;
    let intensity = 0;
    if (this.config.godrays && !this.underwater && elevation > 0.015) {
      const lowSun = smoothstep(0.02, 0.18, elevation) * (1 - smoothstep(0.22, 0.55, elevation));
      intensity = lowSun * 0.5;
    }
    const sunPoint = this.camera.position.clone().addScaledVector(this.sunDirection, 260);
    sunPoint.project(this.camera);
    const visible = sunPoint.z < 1 && sunPoint.z > -1 && Math.abs(sunPoint.x) < 1.4 && Math.abs(sunPoint.y) < 1.4;
    this.sunScreen.set(sunPoint.x * 0.5 + 0.5, sunPoint.y * 0.5 + 0.5);
    if (!visible) intensity = 0;

    if (uniforms['uSunScreen']) (uniforms['uSunScreen'].value as THREE.Vector2).copy(this.sunScreen);
    if (uniforms['uIntensity']) uniforms['uIntensity'].value = intensity;
    if (uniforms['uAspect']) uniforms['uAspect'].value = this.width / Math.max(1, this.height);
    const sunUniform = uniforms['uSunColor'];
    if (sunUniform) (sunUniform.value as THREE.Color).copy(this.sunColor);
  }

  private updatePetals(dt: number, enabled: boolean): void {
    if (!this.petals || !this.petalPositions) return;
    this.petals.visible = enabled;
    this.petals.position.copy(this.camera.position);
    if (!enabled) return;

    const positions = this.petalPositions;
    const count = positions.length / 3;
    for (let index = 0; index < count; index += 1) {
      const offset = index * 3;
      positions[offset] = (positions[offset] ?? 0) + Math.sin(this.elapsed * 0.9 + index) * dt * 0.35 + dt * 0.42;
      positions[offset + 1] = (positions[offset + 1] ?? 0) - dt * (0.35 + (index % 5) * 0.06);
      positions[offset + 2] = (positions[offset + 2] ?? 0) + Math.cos(this.elapsed * 0.7 + index * 0.7) * dt * 0.3;
      if ((positions[offset + 1] ?? 0) < -6) {
        positions[offset] = (Math.random() - 0.5) * 26;
        positions[offset + 1] = 8 + Math.random() * 3;
        positions[offset + 2] = (Math.random() - 0.5) * 26;
      }
    }
    const attribute = this.petals.geometry.getAttribute('position');
    attribute.needsUpdate = true;
  }
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
