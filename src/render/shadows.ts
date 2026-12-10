/**
 * Cascaded sun shadows for the voxel renderer.
 *
 * Three depth-only cameras follow the player in fixed-size slices. Cascade
 * centres snap to whole shadow texels, so the shadow edge does not crawl or
 * pop while the player walks and chunks stream. Terrain meshes are on layer 1;
 * sky, petals, water and selection stay on layer 0 and never render into a map.
 */

import * as THREE from 'three';
import type { QualityConfig } from './quality';

const BIAS_MATRIX = new THREE.Matrix4().set(
  0.5, 0, 0, 0.5,
  0, 0.5, 0, 0.5,
  0, 0, 0.5, 0.5,
  0, 0, 0, 1,
);

export class ShadowCascades {
  readonly matrices: THREE.Matrix4[] = [];
  readonly splits: number[] = [0, 0, 0];
  readonly textures: (THREE.Texture | null)[] = [null, null, null];
  private readonly cameras: THREE.OrthographicCamera[] = [];
  private readonly targets: THREE.WebGLRenderTarget[] = [];
  private readonly depthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  private readonly clearColor = new THREE.Color();
  private config: QualityConfig | null = null;
  private mapSize = 0;
  private enabled = false;
  /** What the last shadow render was drawn for. */
  private readonly lastCenter = new THREE.Vector3(Number.POSITIVE_INFINITY, 0, 0);
  private readonly lastSun = new THREE.Vector3(0, 1, 0);
  private dirty = true;
  private readonly lightView = new THREE.Matrix4();

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
  ) {
    for (let index = 0; index < 3; index += 1) {
      const camera = new THREE.OrthographicCamera(-16, 16, 16, -16, 1, 280);
      camera.layers.set(1);
      camera.matrixAutoUpdate = true;
      this.cameras.push(camera);
      this.matrices.push(new THREE.Matrix4());
    }
  }

  get active(): boolean {
    return this.enabled && this.config !== null && this.config.cascades > 0;
  }

  get cascadeCount(): number {
    return this.active ? (this.config?.cascades ?? 0) : 0;
  }

  get mapSizeValue(): number {
    return this.mapSize;
  }

  /** Forces a shadow render next frame, for example when terrain changes. */
  invalidate(): void {
    this.dirty = true;
  }

  configure(config: QualityConfig): void {
    this.config = config;
    this.enabled = config.shadows && config.cascades > 0;
    if (this.mapSize !== config.shadowMapSize) {
      this.disposeTargets();
      this.mapSize = config.shadowMapSize;
    }
    if (!this.enabled) {
      for (const camera of this.cameras) camera.layers.set(1);
      return;
    }
    if (this.targets.length < config.cascades) this.createTargets(config.cascades, config.shadowMapSize);
    if (config.cascades === 1) this.splits[0] = config.shadowDistance;
    else if (config.cascades === 2) {
      this.splits[0] = config.shadowDistance * 0.36;
      this.splits[1] = config.shadowDistance;
    } else {
      this.splits[0] = config.shadowDistance * 0.22;
      this.splits[1] = config.shadowDistance * 0.56;
      this.splits[2] = config.shadowDistance;
    }
  }

  /**
   * Rebuilds all active cascades. `sunDirection` points from the world toward
   * the sun. A low sun still casts; below the horizon the caller disables it.
   */
  update(camera: THREE.PerspectiveCamera, sunDirection: THREE.Vector3): void {
    if (!this.active) return;
    const config = this.config;
    if (!config) return;

    // Reuse the last map while the view is unchanged: the sun has barely moved
    // and the camera is still inside the same few blocks. A still view then
    // costs one shadow render instead of one per frame.
    const moved = this.lastCenter.distanceToSquared(camera.position) > 9;
    const sunMoved = this.lastSun.dot(sunDirection) < 0.99985;
    if (!this.dirty && !moved && !sunMoved) return;
    this.dirty = false;
    this.lastCenter.copy(camera.position);
    this.lastSun.copy(sunDirection);

    const oldBackground = this.scene.background;
    const oldOverride = this.scene.overrideMaterial;
    this.renderer.getClearColor(this.clearColor);
    const oldAlpha = this.renderer.getClearAlpha();

    this.scene.background = null;
    this.scene.overrideMaterial = this.depthMaterial;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setRenderTarget(null);

    camera.updateMatrixWorld();
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);

    for (let index = 0; index < config.cascades; index += 1) {
      const splitEnd = this.splits[index] ?? config.shadowDistance;
      const splitStart = index === 0 ? 0 : this.splits[index - 1] ?? 0;
      const centerDistance = (splitStart + splitEnd) * 0.5;
      const radius = Math.max(13, (splitEnd - splitStart) * 0.92 + 5);
      const center = camera.position.clone().addScaledVector(forward, centerDistance);
      const lightCamera = this.cameras[index];
      const target = this.targets[index];
      if (!lightCamera || !target) continue;

      lightCamera.left = -radius;
      lightCamera.right = radius;
      lightCamera.top = radius;
      lightCamera.bottom = -radius;
      lightCamera.near = 1;
      lightCamera.far = 260;
      lightCamera.position.copy(center).addScaledVector(sunDirection, 128);
      lightCamera.lookAt(center);
      lightCamera.updateMatrixWorld();
      lightCamera.updateProjectionMatrix();

      // Snap the centre in light space to whole texels.
      this.lightView.copy(lightCamera.matrixWorldInverse);
      const viewCenter = center.clone().applyMatrix4(this.lightView);
      const texel = (radius * 2) / Math.max(1, this.mapSize);
      const offset = new THREE.Vector3(
        Math.round(viewCenter.x / texel) * texel - viewCenter.x,
        Math.round(viewCenter.y / texel) * texel - viewCenter.y,
        0,
      ).applyMatrix4(new THREE.Matrix4().extractRotation(lightCamera.matrixWorld));
      lightCamera.position.add(offset);
      lightCamera.updateMatrixWorld();

      this.matrices[index]?.copy(BIAS_MATRIX).multiply(lightCamera.projectionMatrix).multiply(lightCamera.matrixWorldInverse);

      this.renderer.setRenderTarget(target);
      this.renderer.clear(true, true, false);
      this.renderer.render(this.scene, lightCamera);
    }

    this.scene.background = oldBackground;
    this.scene.overrideMaterial = oldOverride;
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(this.clearColor, oldAlpha);
  }

  dispose(): void {
    this.disposeTargets();
    this.depthMaterial.dispose();
  }

  private createTargets(count: number, size: number): void {
    this.disposeTargets();
    for (let index = 0; index < count; index += 1) {
      const target = new THREE.WebGLRenderTarget(size, size, {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: true,
        stencilBuffer: false,
      });
      target.texture.name = `shadow-cascade-${index}`;
      target.texture.generateMipmaps = false;
      target.texture.colorSpace = THREE.NoColorSpace;
      this.targets.push(target);
      this.textures[index] = target.texture;
    }
    this.mapSize = size;
    this.dirty = true;
  }

  private disposeTargets(): void {
    for (const target of this.targets) target.dispose();
    this.targets.length = 0;
    this.textures.fill(null);
  }
}
