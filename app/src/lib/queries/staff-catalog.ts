import { createClient } from "@/lib/supabase/server";
import type { StaffModifierGroup, StaffProductDetail } from "@/types/menu";

/**
 * Variantes y personalizaciones de la carta, para el selector del mesero.
 * `get_public_menu` no las trae; se leen con la sesión del personal (la RLS
 * de lectura es por membresía, así que sirve también a meseros).
 */
export async function getStaffProductDetails(
  restaurantId: string
): Promise<Record<string, StaffProductDetail>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .select(
      "id, product_variants(id, name, price, position), product_modifier_groups(position, modifier_groups(id, name, min_select, max_select, allow_repeat, modifier_options(id, name, price, position)))"
    )
    .eq("restaurant_id", restaurantId)
    .eq("active", true);
  if (error) throw error;

  const out: Record<string, StaffProductDetail> = {};
  for (const p of data ?? []) {
    const variants = [...(p.product_variants ?? [])]
      .sort((a, b) => a.position - b.position)
      .map(({ id, name, price }) => ({ id, name, price: Number(price) }));
    const groups: StaffModifierGroup[] = [...(p.product_modifier_groups ?? [])]
      .sort((a, b) => a.position - b.position)
      .flatMap((link) => {
        const g = Array.isArray(link.modifier_groups)
          ? link.modifier_groups[0]
          : link.modifier_groups;
        if (!g) return [];
        return [
          {
            id: g.id,
            name: g.name,
            min_select: g.min_select,
            max_select: g.max_select,
            allow_repeat: g.allow_repeat,
            options: [...(g.modifier_options ?? [])]
              .sort((a, b) => a.position - b.position)
              .map((o) => ({ id: o.id, name: o.name, price: Number(o.price) })),
          },
        ];
      });
    out[p.id] = { variants, groups };
  }
  return out;
}

export interface TicketItemView {
  id: string;
  productId: string | null;
  productName: string;
  quantity: number;
  notes: string | null;
  cancelled: boolean;
  unitPrice: number;
  /** Variante guardada en la línea (null si no tenía). */
  variantId: string | null;
  /** Personalizaciones elegidas: "Extra queso x2". */
  options: string[];
}

export interface TicketView {
  id: string;
  number: number;
  /** Pedido al que pertenece; null si la mesa tiene uno solo. */
  folio: number | null;
  createdAt: string;
  authorName: string | null;
  /** Ya no se ve en cocina cuando el mesero la marcó lista. */
  ready: boolean;
  /** Nota de toda la comanda. */
  notes: string | null;
  items: TicketItemView[];
}

export interface ActiveOrderView {
  id: string;
  folio: number;
  /** Sesión de mesa vigente (para reabrir). */
  tableSessionId: string | null;
  /** La mesa tiene la cuenta pedida (llamada BILL viva). */
  billRequested: boolean;
  tickets: TicketView[];
}

/** "A nombre de" de la mesa abierta (lo pone el mesero; sale en la comanda). */
export async function getTableCustomerName(tableId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("table_sessions")
    .select("customer_label")
    .eq("table_id", tableId)
    .eq("status", "ACTIVE")
    .eq("table_kind", "TABLE")
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data?.customer_label ?? null;
}

/**
 * Pedido vigente de la mesa (sesión activa, no cancelado) con las comandas de
 * TODOS sus pedidos: lo que se agrega desde Caja nace como otro pedido de la
 * misma cuenta. El `id` es el del más reciente, donde va la próxima comanda.
 */
export async function getActiveOrderForTable(
  tableId: string
): Promise<ActiveOrderView | null> {
  const supabase = await createClient();
  const { data: orders, error } = await supabase
    .from("orders")
    .select("id, folio, table_session_id, table_sessions!inner(status)")
    .eq("table_id", tableId)
    .eq("cancelled", false)
    .eq("table_sessions.status", "ACTIVE")
    .not("status", "in", "(REJECTED,CANCELLED)")
    .order("created_at", { ascending: false });
  if (error) throw error;
  const order = orders[0];
  if (!order) return null;
  const orderIds = orders.map((o) => o.id);
  const folioOf = new Map(orders.map((o) => [o.id, o.folio]));

  const { data: tickets, error: tErr } = await supabase
    .from("tickets")
    .select("id, order_id, number, created_at, created_by, kitchen_status, notes")
    .in("order_id", orderIds)
    .order("created_at");
  if (tErr) throw tErr;
  const { data: lines, error: lErr } = await supabase
    .from("order_items")
    .select(
      "id, ticket_id, product_id, product_name, quantity, notes, cancelled, unit_price"
    )
    .in("order_id", orderIds)
    .order("created_at");
  if (lErr) throw lErr;

  // variant_id y order_item_options.qty aún no están en database.ts.
  const { data: extra } = (await supabase
    .from("order_items")
    .select("id, variant_id" as string)
    .in("order_id", orderIds)) as unknown as {
    data: { id: string; variant_id: string | null }[] | null;
  };
  const variantOf = new Map((extra ?? []).map((r) => [r.id, r.variant_id]));
  const lineIds = (lines ?? []).map((l) => l.id);
  const optionsOf = new Map<string, string[]>();
  if (lineIds.length) {
    const { data: opts } = (await supabase
      .from("order_item_options")
      .select("order_item_id, value_name, qty" as string)
      .in("order_item_id", lineIds)) as unknown as {
      data: { order_item_id: string; value_name: string; qty: number | null }[] | null;
    };
    for (const o of opts ?? []) {
      const label = (o.qty ?? 1) > 1 ? `${o.value_name} x${o.qty}` : o.value_name;
      optionsOf.set(o.order_item_id, [...(optionsOf.get(o.order_item_id) ?? []), label]);
    }
  }

  const { data: billCalls } = await supabase
    .from("waiter_calls")
    .select("id")
    .eq("table_id", tableId)
    .eq("type", "BILL")
    .in("status", ["PENDING", "ACCEPTED"])
    .limit(1);

  const authorIds = [
    ...new Set((tickets ?? []).map((t) => t.created_by).filter(Boolean)),
  ] as string[];
  const names = new Map<string, string | null>();
  if (authorIds.length) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", authorIds);
    for (const p of profiles ?? []) names.set(p.id, p.full_name);
  }

  return {
    id: order.id,
    folio: order.folio,
    tableSessionId: order.table_session_id,
    billRequested: (billCalls ?? []).length > 0,
    tickets: (tickets ?? []).map((t) => ({
      id: t.id,
      number: t.number,
      folio: orders.length > 1 ? (folioOf.get(t.order_id) ?? null) : null,
      createdAt: t.created_at,
      authorName: t.created_by ? (names.get(t.created_by) ?? null) : null,
      ready: t.kitchen_status === "completed",
      notes: t.notes,
      items: (lines ?? [])
        .filter((i) => i.ticket_id === t.id)
        .map((i) => ({
        id: i.id,
        productId: i.product_id,
        productName: i.product_name,
        quantity: i.quantity,
        notes: i.notes,
        cancelled: i.cancelled,
        unitPrice: Number(i.unit_price),
        variantId: variantOf.get(i.id) ?? null,
        options: optionsOf.get(i.id) ?? [],
      })),
    })),
  };
}
