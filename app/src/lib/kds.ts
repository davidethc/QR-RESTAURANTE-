/** Lógica pura del KDS (M05): colores del cronómetro, formato y conteo. */

export type TimerTone = "green" | "yellow" | "red";

export interface KdsThresholds {
  warn_minutes: number;
  alert_minutes: number;
}

export const DEFAULT_THRESHOLDS: KdsThresholds = { warn_minutes: 10, alert_minutes: 20 };

export interface KitchenLine {
  id: string;
  quantity: number;
  product_name: string;
  variant_name: string | null;
  notes: string | null;
  options: { group: string | null; name: string | null; qty: number | null }[];
}

export interface KitchenTicket {
  ticket_id: string;
  number: number;
  kitchen_status: "pending" | "completed";
  is_new: boolean;
  created_at: string;
  completed_at: string | null;
  elapsed_seconds: number;
  order_id: string;
  folio: number | string | null;
  short_code: string | null;
  service_type: string | null;
  order_status: string;
  order_notes: string | null;
  place_label: string | null;
  table_number: number | null;
  customer_name: string | null;
  author_user_id: string | null;
  author_name: string | null;
  source: "digital_menu" | "staff";
  lines: KitchenLine[];
}

export interface KitchenTicketsPayload {
  pending_count: number;
  total: number;
  kds_enabled: boolean;
  thresholds: KdsThresholds;
  tickets: KitchenTicket[];
}

/** verde: < warn; amarillo: warn..alert; rojo: >= alert. */
export function timerTone(elapsedMinutes: number, t: KdsThresholds): TimerTone {
  if (elapsedMinutes >= t.alert_minutes) return "red";
  if (elapsedMinutes >= t.warn_minutes) return "yellow";
  return "green";
}

/** "05:32", con tope "+99 min". */
export function formatTimer(elapsedSeconds: number): string {
  const s = Math.max(0, Math.floor(elapsedSeconds));
  const m = Math.floor(s / 60);
  if (m > 99) return "+99 min";
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** Cuenta COMANDAS (tickets) pendientes, no pedidos distintos. */
export function countPendingTickets(tickets: Pick<KitchenTicket, "kitchen_status">[]): number {
  return tickets.filter((t) => t.kitchen_status === "pending").length;
}

/** Rótulo de la nota: la de un cambio la escribe change_order_item. */
export function ticketNoteLabel(notes: string): string {
  return notes.startsWith("YA NO PREPARAR") ? "Cambio en el pedido" : "Nota de toda la comanda";
}

/** Precios que salen en el papel de una comanda. */
export interface ComandaMoney {
  /** Precio de cada línea (id de la línea -> cantidad × precio). */
  lines: Record<string, number>;
  shipping: number;
  total: number;
}

/** Suma en centavos: los cancelados no cuentan. */
export function comandaMoney(
  items: { id: string; subtotal: number; cancelled: boolean }[],
  shipping: number | null = null
): ComandaMoney {
  const live = items.filter((i) => !i.cancelled);
  const cents = live.reduce((sum, i) => sum + Math.round(i.subtotal * 100), 0) + Math.round((shipping ?? 0) * 100);
  return {
    lines: Object.fromEntries(live.map((i) => [i.id, i.subtotal])),
    shipping: shipping ?? 0,
    total: cents / 100,
  };
}

export function pendingLabel(n: number): string {
  return n === 1 ? "1 comanda por preparar" : `${n} comandas por preparar`;
}

const COUNTER_LABEL: Record<string, string> = {
  dine_in_no_table: "Para comer aquí",
  takeaway: "Para llevar",
  delivery: "Domicilio",
};

/**
 * Lugar de la comanda. La base rotula todo lo de mostrador "Para llevar #N" en
 * `place_label`: el tipo real viene en `service_type` y de ahí solo se toma el
 * número. El nombre del cliente va aparte (`customer_name`).
 */
export function serviceLabel(t: Pick<KitchenTicket, "service_type" | "table_number" | "place_label">): string {
  const counter = COUNTER_LABEL[t.service_type ?? ""];
  if (counter && t.table_number == null) {
    const number = /#(\d+)/.exec(t.place_label ?? "")?.[1];
    return number ? `${counter} #${number}` : counter;
  }
  switch (t.service_type) {
    case "DELIVERY":
      return "Domicilio";
    case "DINE_IN":
      return t.table_number != null ? `Mesa ${t.table_number}` : "En el local";
    case "TAKEAWAY":
      return "Para llevar";
    default:
      return t.place_label ?? "En el local";
  }
}
