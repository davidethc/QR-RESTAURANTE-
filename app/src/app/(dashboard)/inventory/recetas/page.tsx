import type { Metadata } from "next";
import { getRecipes } from "@/lib/queries/inventory";
import { RecipesWorkspace } from "../_components/recipes-workspace";
import { requireStartedInventory } from "../started";

// Ver la nota en (dashboard)/layout.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Recetas" };

export default async function RecipesPage() {
  const { restaurant, inventory } = await requireStartedInventory();
  const recipes = await getRecipes(restaurant.id);
  return <RecipesWorkspace restaurantId={restaurant.id} recipes={recipes} ingredients={inventory.ingredients} />;
}
