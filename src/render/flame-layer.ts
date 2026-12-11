/**
 * The flame layer: owns the campfire plume, places it over an ember block and
 * publishes its state for a capture log.
 *
 * The renderer only calls `show` and `update`, so the plume's Three objects and
 * its debug probe live here and not in the renderer core.
 */

import type * as THREE from 'three';
import { createFlamePlume, type FlamePlume } from './flame-plume';

export interface FlameSpot {
  x: number;
  y: number;
  z: number;
}

export class FlameLayer {
  private plume: FlamePlume | null = null;

  constructor(private readonly scene: THREE.Scene) {}

  /** Show the plume over an ember block, or hide it with null. */
  show(spot: FlameSpot | null): void {
    if (!spot) {
      if (this.plume) this.plume.points.visible = false;
      return;
    }
    if (!this.plume) {
      this.plume = createFlamePlume();
      this.scene.add(this.plume.points);
    }
    this.plume.place(spot);
  }

  update(dt: number, camera: THREE.Camera): void {
    this.plume?.update(dt);
    this.publish(camera);
  }

  /**
   * The flame's state at the moment the frame is drawn: does it exist, is it in
   * the graph, is it visible, and what point size does it compute here.
   */
  private publish(camera: THREE.Camera): void {
    if (typeof window === 'undefined' || !window.location.search.includes('debug=1')) return;
    const points = this.plume?.points;
    const geometry = points?.geometry as THREE.BufferGeometry | undefined;
    const attribute = geometry?.getAttribute('position') as THREE.BufferAttribute | undefined;
    const material = points?.material as THREE.ShaderMaterial | undefined;
    const distance = points ? camera.position.distanceTo(points.position) : -1;
    const first: Array<[number, number, number]> = [];
    if (attribute) {
      for (let index = 0; index < Math.min(3, attribute.count); index += 1) {
        first.push([attribute.getX(index), attribute.getY(index), attribute.getZ(index)]);
      }
    }
    (window as unknown as { __vfFlame?: unknown }).__vfFlame = {
      exists: Boolean(this.plume),
      visible: points?.visible ?? false,
      inScene: Boolean(points?.parent),
      position: points ? { x: points.position.x, y: points.position.y, z: points.position.z } : null,
      blending: material?.blending,
      depthWrite: material?.depthWrite,
      depthTest: material?.depthTest,
      transparent: material?.transparent,
      count: attribute?.count ?? 0,
      first,
      distance,
      // Same expression the flame shader uses, so the log matches the frame.
      pointSize: distance > 0 ? 1.0 * (46 / Math.max(0.4, distance)) : 0,
    };
  }
}
