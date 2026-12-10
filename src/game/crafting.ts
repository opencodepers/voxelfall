/**
 * Crafting helpers. The recipe data lives in items.ts; this module turns it
 * into the small view model the recipe book needs.
 */

import type { ItemId } from '../contracts';
import {
  InventoryModel,
  RECIPES,
  itemName,
  recipeById,
  type Recipe,
  type RecipeIngredient,
} from './items';

export interface IngredientStatus {
  readonly label: string;
  readonly have: number;
  readonly need: number;
  readonly ok: boolean;
}

export interface RecipeStatus {
  readonly recipe: Recipe;
  readonly craftable: boolean;
  readonly ingredients: readonly IngredientStatus[];
  readonly outputName: string;
  readonly outputCount: number;
}

function ingredientHave(inventory: InventoryModel, entry: RecipeIngredient): number {
  return entry.itemIds.reduce((sum, itemId) => sum + inventory.count(itemId), 0);
}

function ingredientLabel(entry: RecipeIngredient): string {
  return entry.itemIds.map((itemId) => itemName(itemId)).join(' / ');
}

export function recipeStatus(inventory: InventoryModel, recipe: Recipe): RecipeStatus {
  const ingredients = recipe.ingredients.map((entry) => {
    const have = ingredientHave(inventory, entry);
    return {
      label: ingredientLabel(entry),
      have,
      need: entry.count,
      ok: have >= entry.count,
    };
  });
  return {
    recipe,
    craftable: ingredients.every((entry) => entry.ok) && inventory.canAdd(recipe.output.itemId, recipe.output.count),
    ingredients,
    outputName: itemName(recipe.output.itemId),
    outputCount: recipe.output.count,
  };
}

export function recipeBook(inventory: InventoryModel): readonly RecipeStatus[] {
  return RECIPES.map((recipe) => recipeStatus(inventory, recipe));
}

export function craftRecipe(inventory: InventoryModel, recipeId: string): boolean {
  const recipe = recipeById(recipeId);
  if (!recipe) return false;
  return inventory.craft(recipe);
}

export function missingIngredients(inventory: InventoryModel, recipe: Recipe): readonly ItemId[] {
  const missing: ItemId[] = [];
  for (const entry of recipe.ingredients) {
    const have = ingredientHave(inventory, entry);
    if (have >= entry.count) continue;
    missing.push(entry.itemIds[0] ?? '');
  }
  return missing;
}
