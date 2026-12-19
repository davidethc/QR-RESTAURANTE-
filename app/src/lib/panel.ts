import { addDays, businessDate } from "@/lib/reports-dates";
import { PAYMENT_METHOD_LABEL } from "@/lib/payment-method-labels";
import type { PaymentMethod } from "@/config/constants";
import type { SalesNote } from "@/types/customers";
import type { Purchase } from "@/types/inventory";

/** Periodo del panel de Hoy y de Ventas (los tres que calculan las consultas de la base). */
export type PanelRange = "hoy" | "7d" | "30d";

export const PANEL_RANGES: { value: PanelRange; label: string; sentence: string; days: 1 | 7 | 30 }[] = [
  { value: "hoy", label: "Hoy", sentence: "hoy", days: 1 },
  { value: "7d", label: "Últimos 7 días", sentence: "los últimos 7 días", days: 7 },
  { value: "30d", label: "Últimos 30 días", sentence: "los últimos 30 días", days: 30 },
];

export function parsePanelRange(raw: string | undefined) {
  return PANEL_RANGES.find((r) => r.value === raw) ?? PANEL_RANGES[0];
}

export type DayRow = { date: string; sales: number; purchases: number; count: number };

/** Un renglón por día del rango, con cero donde no hubo nada. */
export function dayRows({
  from,
  to,
  sales,
  purchases = [],
  notes = [],
  timezone,
  cutoff,
}: {
  from: string;
  to: string;
  sales: { date: string; total: number }[];
  purchases?: Pick<Purchase, "purchased_on" | "status" | "total">[];
  notes?: Pick<SalesNote, "at">[];
  timezone: string;
  cutoff: string;
}): DayRow[] {
  const rows = new Map<string, DayRow>();
  for (let date = from; date <= to; date = addDays(date, 1)) rows.set(date, { date, sales: 0, purchases: 0, count: 0 });
  for (const s of sales) {
    const row = rows.get(s.date);
    if (row) row.sales += Number(s.total);
  }
  for (const p of purchases) {
    const row = p.status === "POSTED" ? rows.get(p.purchased_on) : undefined;
    if (row) row.purchases += Number(p.total);
  }
  for (const n of notes) {
    const row = rows.get(businessDate(new Date(n.at), timezone, cutoff));
    if (row) row.count += 1;
  }
  return [...rows.values()];
}

/** Compras del periodo y lo que todavía se debe a proveedores (de cualquier fecha). */
export function purchaseTotals(purchases: Purchase[], from: string, to: string) {
  const posted = purchases.filter((p) => p.status === "POSTED");
  const inRange = posted.filter((p) => p.purchased_on >= from && p.purchased_on <= to);
  const owed = posted.filter((p) => p.paid_at === null);
  const sum = (rows: Purchase[]) => rows.reduce((total, p) => total + Number(p.total), 0);
  return { count: inRange.length, total: sum(inRange), owedCount: owed.length, owedTotal: sum(owed) };
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function methodsText(methods: PaymentMethod[]): string {
  return methods.length > 0 ? methods.map((m) => PAYMENT_METHOD_LABEL[m]).join(" + ") : "Sin pago";
}
