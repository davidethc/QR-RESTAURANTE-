import type { Metadata } from "next";
import { connection } from "next/server";
import { requireRouteAccess } from "@/lib/auth/require-route-access";
import { getInventory, getRecipes } from "@/lib/queries/inventory";
import { getMyRestaurant } from "@/lib/queries/staff";
import { SetupWizard } from "./_components/setup-wizard";
import { StockWorkspace } from "./_components/stock-workspace";

// Ver la nota en (dashboard)/layout.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Inventario" };

export default async function InventoryPage() {
  await connection();
  const session = await getMyRestaurant();
  requireRouteAccess(session, "/inventory");

  const inventory = await getInventory(session.restaurant.id);
  // Nunca se activó: arranque guiado (retoma donde se quedó).
  if (!inventory.enabled_at) {
    const recipes = await getRecipes(session.restaurant.id);
    return <SetupWizard restaurantId={session.restaurant.id} inventory={inventory} recipes={recipes} />;
  }
  return <StockWorkspace restaurantId={session.restaurant.id} timeZone={session.restaurant.timezone} inventory={inventory} />;
}
