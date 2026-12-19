import type { Metadata } from "next";
import { listPurchases } from "@/lib/queries/inventory";
import { PurchasesWorkspace } from "../_components/purchases-workspace";
import { requireStartedInventory } from "../started";

// Ver la nota en (dashboard)/layout.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Compras" };

export default async function PurchasesPage() {
  const { restaurant } = await requireStartedInventory();
  const purchases = await listPurchases(restaurant.id);
  const monthPrefix = new Intl.DateTimeFormat("en-CA", { timeZone: restaurant.timezone }).format(new Date()).slice(0, 7);
  return <PurchasesWorkspace restaurantId={restaurant.id} purchases={purchases} monthPrefix={monthPrefix} />;
}
