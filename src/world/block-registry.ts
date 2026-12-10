import type { BlockDefinition, BlockId, BlockRegistry } from '../contracts';

/** Small, strict id registry. Block ids never change once published. */
export class DefaultBlockRegistry implements BlockRegistry {
  private readonly byId = new Map<BlockId, BlockDefinition>();
  private readonly nameIndex = new Map<string, BlockDefinition>();

  get size(): number {
    return this.byId.size;
  }

  define(definition: BlockDefinition): void {
    if (definition.id <= 0) {
      throw new Error(`Block "${definition.name}" needs a positive id (0 is air).`);
    }
    if (this.byId.has(definition.id)) {
      throw new Error(`Block id ${definition.id} is already registered.`);
    }
    if (this.nameIndex.has(definition.name)) {
      throw new Error(`Block name "${definition.name}" is already registered.`);
    }
    this.byId.set(definition.id, definition);
    this.nameIndex.set(definition.name, definition);
  }

  get(id: BlockId): BlockDefinition | undefined {
    return this.byId.get(id);
  }

  require(id: BlockId): BlockDefinition {
    const definition = this.byId.get(id);
    if (!definition) throw new Error(`Unknown block id ${id}.`);
    return definition;
  }

  byName(name: string): BlockDefinition | undefined {
    return this.nameIndex.get(name);
  }

  all(): readonly BlockDefinition[] {
    return [...this.byId.values()].sort((a, b) => a.id - b.id);
  }
}

export function createBlockRegistry(definitions: readonly BlockDefinition[] = []): BlockRegistry {
  const registry = new DefaultBlockRegistry();
  for (const definition of definitions) registry.define(definition);
  return registry;
}
