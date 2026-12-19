import type { Metadata } from "next";
import { listInventoryCounts } from "@/lib/queries/inventory";
import { CountWorkspace } from "../_components/count-workspace";
import { requireStartedInventory } from "../started";

// Ver la nota en (dashboard)/layout.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Conteo" };

export default async function CountPage() {
  const { restaurant, inventory } = await requireStartedInventory();
  const counts = await listInventoryCounts(restaurant.id);
  return <CountWorkspace restaurantId={restaurant.id} timeZone={restaurant.timezone} ingredients={inventory.ingredients} counts={counts} />;
}
