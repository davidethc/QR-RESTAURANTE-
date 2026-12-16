import { createClient } from "@/lib/supabase/server";
import { callUntypedRpc } from "@/lib/supabase/untyped-rpc";
import type { CustomerSummary, SalesNote } from "@/types/customers";

export async function listCustomers(restaurantId: string): Promise<CustomerSummary[]> {
  const supabase = await createClient();
  const { data, error } = await callUntypedRpc<CustomerSummary[]>(supabase, "list_customers", {
    p_restaurant_id: restaurantId,
    p_search: null,
    p_limit: 1000,
  });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function listSalesNotes(restaurantId: string, days: 1 | 7 | 30): Promise<SalesNote[]> {
  const supabase = await createClient();
  const { data, error } = await callUntypedRpc<SalesNote[]>(supabase, "list_sales_notes", {
    p_restaurant_id: restaurantId,
    p_days: days,
  });
  if (error) throw new Error(error.message);
  return data ?? [];
}
