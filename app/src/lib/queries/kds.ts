import { createClient } from "@/lib/supabase/server";
import { comandaMoney, type ComandaMoney, type KitchenTicketsPayload } from "@/lib/kds";

export async function getKitchenTickets(
  restaurantId: string,
  status: "pending" | "completed" = "pending",
  limit = 50,
  offset = 0
): Promise<KitchenTicketsPayload> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_kitchen_tickets", {
    p_restaurant_id: restaurantId,
    p_status: status,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) throw error;
  return data as unknown as KitchenTicketsPayload;
}

/** Precios de una comanda para su papel; null si no se pudieron leer. */
export async function getComandaMoney(ticketId: string): Promise<ComandaMoney | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tickets")
    .select("number, orders!inner(shipping_cost), order_items(id, subtotal, cancelled)")
    .eq("id", ticketId)
    .maybeSingle();
  if (error || !data) return null;
  return comandaMoney(data.order_items, data.number === 1 ? data.orders.shipping_cost : null);
}
