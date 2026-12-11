/**
 * Tool rules: tier, speed per block kind, what can be harvested, and drops.
 * The numbers are multipliers on the block's hardness in seconds.
 */

import type { BlockDefinition, ItemId } from '../contracts';
import { getItem, itemForBlock } from './items';

export interface ToolProfile {
  readonly kind: string;
  readonly tier: number;
}

/** Ores drop their resource item, not the block. */
const ORE_DROPS: Readonly<Record<string, ItemId>> = {
  coal: 'coal',
  ferrite: 'iron',
  emberore: 'ember',
};

export function profileFor(itemId: ItemId | undefined): ToolProfile | null {
  if (!itemId) return null;
  const tool = getItem(itemId)?.tool;
  if (!tool) return null;
  return { kind: tool.kind, tier: tool.tier };
}

/** True when this tool may take this block. A pick is needed for rock. */
export function canHarvest(definition: BlockDefinition, tool: ToolProfile | null): boolean {
  if (definition.hardness < 0) return false;
  if (definition.tool === 'pick') {
    if (tool?.kind !== 'pick') return false;
    // Iron needs a stone pick. Coal only needs any pick.
    if (definition.name === 'ferrite' && tool.tier < 2) return false;
  }
  return true;
}

/** Seconds to break one block. Hand is 1x, wood pick 2x, stone pick 4x. */
export function miningSeconds(definition: BlockDefinition, tool: ToolProfile | null): number {
  if (definition.hardness < 0) return Infinity;
  const base = definition.hardness;
  if (definition.tool === 'pick' && tool?.kind === 'pick') {
    return base * (tool.tier >= 2 ? 0.25 : 0.5);
  }
  if (definition.tool === 'axe' && tool?.kind === 'axe') return base * 0.4;
  if (definition.tool === 'shovel' && tool?.kind === 'shovel') return base * 0.4;
  if (tool && tool.kind === definition.tool) return base * 0.6;
  return base;
}

/** One item per mined block, or null when the tool is too weak. */
export function dropFor(definition: BlockDefinition): ItemId | null {
  return ORE_DROPS[definition.name] ?? itemForBlock(definition.id) ?? null;
}

/** Short line for the HUD when a block needs a better tool. */
export function toolHint(definition: BlockDefinition, tool: ToolProfile | null): string | null {
  if (canHarvest(definition, tool)) return null;
  if (definition.tool !== 'pick') return null;
  if (definition.name === 'ferrite') return 'A stone pick is needed for iron';
  return 'A pickaxe is needed for stone';
}
