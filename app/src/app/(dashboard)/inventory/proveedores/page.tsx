import type { Metadata } from "next";
import { listSuppliers } from "@/lib/queries/inventory";
import { SuppliersWorkspace } from "../_components/suppliers-workspace";
import { requireStartedInventory } from "../started";

// Ver la nota en (dashboard)/layout.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Proveedores" };

export default async function SuppliersPage() {
  const { restaurant } = await requireStartedInventory();
  const suppliers = await listSuppliers(restaurant.id);
  return <SuppliersWorkspace restaurantId={restaurant.id} suppliers={suppliers} />;
}
