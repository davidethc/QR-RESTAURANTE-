import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireRouteAccess } from "@/lib/auth/require-route-access";
import { getInventory } from "@/lib/queries/inventory";
import { getMyRestaurant } from "@/lib/queries/staff";

/**
 * Entrada común de Compras, Recetas, Conteo y Proveedores: exige el permiso y
 * que el inventario se haya activado alguna vez; si no, lleva al arranque.
 */
export async function requireStartedInventory() {
  await connection();
  const session = await getMyRestaurant();
  requireRouteAccess(session, "/inventory");
  const inventory = await getInventory(session.restaurant.id);
  if (!inventory.enabled_at) redirect("/inventory");
  return { restaurant: session.restaurant, inventory };
}
