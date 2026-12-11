/**
 * The 2x2 and 3x3 crafting grid. It holds at most one stack per cell, finds
 * the shaped recipe that fits, and takes the result out of the grid.
 */

import type { ItemId, ItemStack } from '../contracts';
import { InventoryModel, itemMaxStack, makeStack } from './items';
import { RECIPE_KEY, SHAPED_RECIPES, type ShapedRecipe } from './recipe-data';

export type GridSize = 2 | 3;

export interface CraftResult {
  readonly recipe: ShapedRecipe;
  readonly output: ItemId;
  readonly count: number;
}

const EMPTY = ' ';
const CELLS = 9;

/** Trimmed bounds of a recipe shape: first and last used row and column. */
function bounds(shape: readonly string[]): { top: number; left: number; height: number; width: number } {
  let top = 3;
  let left = 3;
  let bottom = -1;
  let right = -1;
  for (let row = 0; row < 3; row += 1) {
    for (let column = 0; column < 3; column += 1) {
      if (shape[row]?.[column] === EMPTY || shape[row]?.[column] === undefined) continue;
      top = Math.min(top, row);
      left = Math.min(left, column);
      bottom = Math.max(bottom, row);
      right = Math.max(right, column);
    }
  }
  if (bottom < 0) return { top: 0, left: 0, height: 0, width: 0 };
  return { top, left, height: bottom - top + 1, width: right - left + 1 };
}

function matchesAt(
  recipe: ShapedRecipe,
  cellAt: (row: number, column: number) => ItemStack | null,
  size: GridSize,
  offsetRow: number,
  offsetColumn: number,
): boolean {
  const box = bounds(recipe.shape);
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      const inside =
        row >= offsetRow &&
        row < offsetRow + box.height &&
        column >= offsetColumn &&
        column < offsetColumn + box.width;
      const letter = inside ? recipe.shape[box.top + row - offsetRow]?.[box.left + column - offsetColumn] : EMPTY;
      const stack = cellAt(row, column);
      if (!letter || letter === EMPTY) {
        if (stack) return false;
        continue;
      }
      const key = RECIPE_KEY[letter] ?? [];
      if (!stack || !key.includes(stack.itemId)) return false;
      if (stack.count < 1) return false;
    }
  }
  return true;
}

export class CraftingGrid {
  size: GridSize = 2;
  readonly slots: Array<ItemStack | null> = new Array<ItemStack | null>(CELLS).fill(null);

  setSize(size: GridSize): void {
    this.size = size;
  }

  cell(row: number, column: number): ItemStack | null {
    return this.slots[row * 3 + column] ?? null;
  }

  /** Place one item in a cell, merging with the same item. */
  place(index: number, itemId: ItemId): boolean {
    const stack = this.slots[index];
    const limit = itemMaxStack(itemId);
    if (stack && stack.itemId === itemId) {
      if (stack.count >= limit) return false;
      stack.count += 1;
      return true;
    }
    if (stack) return false;
    this.slots[index] = makeStack(itemId, 1);
    return true;
  }

  /** Take a cell back out. */
  take(index: number): ItemStack | null {
    const stack = this.slots[index] ?? null;
    this.slots[index] = null;
    return stack;
  }

  result(): CraftResult | null {
    for (const recipe of SHAPED_RECIPES) {
      if (recipe.table && this.size < 3) continue;
      const box = bounds(recipe.shape);
      for (let row = 0; row + box.height <= this.size; row += 1) {
        for (let column = 0; column + box.width <= this.size; column += 1) {
          if (!matchesAt(recipe, (r, c) => this.cell(r, c), this.size, row, column)) continue;
          return { recipe, output: recipe.output, count: recipe.count };
        }
      }
    }
    return null;
  }

  /** Move the result to the inventory and take one of each ingredient. */
  craft(inventory: InventoryModel): boolean {
    const found = this.result();
    if (!found) return false;
    if (!inventory.canAdd(found.output, found.count)) return false;
    inventory.add(found.output, found.count);
    for (let index = 0; index < CELLS; index += 1) {
      const stack = this.slots[index];
      if (!stack) continue;
      stack.count -= 1;
      if (stack.count <= 0) this.slots[index] = null;
    }
    return true;
  }

  /** Shift-click: craft while the shape still fits and the inventory has room. */
  craftAll(inventory: InventoryModel): number {
    let made = 0;
    for (let guard = 0; guard < 64; guard += 1) {
      if (!this.craft(inventory)) break;
      made += 1;
    }
    return made;
  }

  /** Give every cell back to the inventory, e.g. when the screen closes. */
  returnAll(inventory: InventoryModel): void {
    for (let index = 0; index < CELLS; index += 1) {
      const stack = this.slots[index];
      if (!stack) continue;
      inventory.add(stack.itemId, stack.count);
      this.slots[index] = null;
    }
  }

  clear(): void {
    this.slots.fill(null);
  }
}
