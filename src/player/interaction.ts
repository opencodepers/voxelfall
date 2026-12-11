/**
 * Block targeting, mining progress, placement preview and placement rules.
 * Mining time varies by block hardness and the equipped tool. A small tool
 * shortcut (T) stands in for a full item system; it is listed in BACKLOG.
 */

import {
  type BlockDefinition,
  type BlockId,
  type BlockRegistry,
  type BlockSelection,
  type Vec3,
} from '../contracts';
import { miningSeconds, type ToolProfile } from '../game/tools';
import { raycastVoxel, type RayHit } from './raycast';

export type ToolMode = 'hand' | 'pick' | 'axe' | 'shovel' | 'shears';

const TOOL_ORDER: readonly ToolMode[] = ['hand', 'pick', 'axe', 'shovel', 'shears'];
export const REACH = 5.5;

export interface InteractionWorld {
  getBlock(x: number, y: number, z: number): BlockId;
  setBlock(x: number, y: number, z: number, blockId: BlockId): boolean;
}

export interface InteractionPlayerBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export class BlockInteraction {
  tool: ToolMode = 'hand';
  tier = 0;
  private hit: RayHit | null = null;
  private progress = 0;
  private progressBlock = '';
  private registry: BlockRegistry;
  private world: InteractionWorld;
  private onChange: (kind: 'break' | 'place', blockId: BlockId, position: Vec3) => void;

  constructor(
    registry: BlockRegistry,
    world: InteractionWorld,
    onChange: (kind: 'break' | 'place', blockId: BlockId, position: Vec3) => void,
  ) {
    this.registry = registry;
    this.world = world;
    this.onChange = onChange;
  }

  update(dt: number, eye: Vec3, direction: Vec3, mining: boolean): void {
    this.hit = raycastVoxel(
      eye,
      direction,
      REACH,
      (x, y, z) => this.world.getBlock(x, y, z),
      (id) => this.isTargetable(id),
    );

    if (!this.hit || !mining) {
      this.progress = 0;
      this.progressBlock = '';
      return;
    }

    const definition = this.registry.get(this.world.getBlock(this.hit.block.x, this.hit.block.y, this.hit.block.z));
    if (!definition || definition.hardness < 0) {
      this.progress = 0;
      return;
    }

    const key = `${this.hit.block.x},${this.hit.block.y},${this.hit.block.z}`;
    if (key !== this.progressBlock) {
      this.progress = 0;
      this.progressBlock = key;
    }

    this.progress += dt / miningTime(definition, { kind: this.tool, tier: this.tier });
    if (this.progress >= 1) {
      const broken = this.world.setBlock(this.hit.block.x, this.hit.block.y, this.hit.block.z, 0);
      if (broken) this.onChange('break', definition.id, this.hit.block);
      this.progress = 0;
      this.progressBlock = '';
    }
  }

  place(selectedBlock: BlockId, playerBounds: InteractionPlayerBounds): boolean {
    if (!this.hit || selectedBlock === 0) return false;
    const target = this.hit.adjacent;
    if (target.y < 1) return false;
    if (!this.canReplace(this.world.getBlock(target.x, target.y, target.z))) return false;
    if (intersectsPlayer(target, playerBounds)) return false;
    const placed = this.world.setBlock(target.x, target.y, target.z, selectedBlock);
    if (placed) this.onChange('place', selectedBlock, target);
    return placed;
  }

  cycleTool(): ToolMode {
    const index = TOOL_ORDER.indexOf(this.tool);
    this.tool = TOOL_ORDER[(index + 1) % TOOL_ORDER.length] ?? 'hand';
    return this.tool;
  }

  selection(playerBounds: InteractionPlayerBounds): BlockSelection {
    const target = this.hit?.block ?? null;
    let placement: Vec3 | null = null;
    if (this.hit) {
      const cell = this.hit.adjacent;
      if (this.canReplace(this.world.getBlock(cell.x, cell.y, cell.z)) && !intersectsPlayer(cell, playerBounds)) {
        placement = cell;
      }
    }
    return { target, placement, mining: this.progress };
  }

  get currentTarget(): RayHit | null {
    return this.hit;
  }

  get miningProgress(): number {
    return this.progress;
  }

  private isTargetable(id: BlockId): boolean {
    if (id === 0) return false;
    const definition = this.registry.get(id);
    return Boolean(definition && !definition.liquid);
  }

  private canReplace(id: BlockId): boolean {
    if (id === 0) return true;
    const definition = this.registry.get(id);
    return Boolean(definition && (definition.liquid || definition.shape === 'cross' || !definition.solid));
  }
}

export function miningTime(definition: BlockDefinition, tool: ToolMode | ToolProfile | null): number {
  const profile: ToolProfile | null =
    tool === null ? null : typeof tool === 'string' ? { kind: tool, tier: 0 } : tool;
  return Math.max(0.08, miningSeconds(definition, profile));
}

function intersectsPlayer(cell: Vec3, bounds: InteractionPlayerBounds): boolean {
  return (
    bounds.maxX > cell.x &&
    bounds.minX < cell.x + 1 &&
    bounds.maxY > cell.y &&
    bounds.minY < cell.y + 1 &&
    bounds.maxZ > cell.z &&
    bounds.minZ < cell.z + 1
  );
}
