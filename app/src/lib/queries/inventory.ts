import { createClient } from "@/lib/supabase/server";
import { callUntypedRpc } from "@/lib/supabase/untyped-rpc";
import type {
  Inventory,
  InventoryAlert,
  InventoryCount,
  ProfitReport,
  Purchase,
  Recipe,
  SupplierSummary,
} from "@/types/inventory";

async function read<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const supabase = await createClient();
  const { data, error } = await callUntypedRpc<T>(supabase, fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const getInventory = (restaurantId: string) =>
  read<Inventory>("get_inventory", { p_restaurant_id: restaurantId });

export const getRecipes = (restaurantId: string) => read<Recipe[]>("get_recipes", { p_restaurant_id: restaurantId });

export const listPurchases = (restaurantId: string, limit = 100) =>
  read<Purchase[]>("list_purchases", { p_restaurant_id: restaurantId, p_limit: limit });

export const listSuppliers = (restaurantId: string) =>
  read<SupplierSummary[]>("list_suppliers", { p_restaurant_id: restaurantId });

export const listInventoryCounts = (restaurantId: string) =>
  read<InventoryCount[]>("list_inventory_counts", { p_restaurant_id: restaurantId, p_limit: 20 });

export const getInventoryAlerts = (restaurantId: string) =>
  read<{ enabled: boolean; items: InventoryAlert[] }>("get_inventory_alerts", { p_restaurant_id: restaurantId });

export const getProfitReport = (restaurantId: string, days: 1 | 7 | 30) =>
  read<ProfitReport>("report_profit", { p_restaurant_id: restaurantId, p_days: days });
