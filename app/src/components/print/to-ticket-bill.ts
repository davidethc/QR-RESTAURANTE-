import { fromCents, splitIncludedTax, toCents } from "@/lib/money";
import { PAYMENT_METHOD_LABEL } from "@/lib/payment-method-labels";
import { SPLIT_MODE } from "@/config/constants";
import { splitItemAmount } from "@/lib/promotions";
import type { Bill, BillItem, PaymentNote } from "@/types/billing";
import type { TicketBill, TicketLine } from "@/types/printing";

/** Menu prices include IVA (owner decision, 2026-09-27). */
export const IVA_RATE_PCT = 15;

/** bill_json fields added by M13 that `types/billing.ts` does not declare yet. */
type PromoItem = BillItem & { promo_discount?: number | null; list_subtotal?: number | null };
type PromoBill = Bill & { promo_discount_total?: number | null };

/** Maps a bill to the ticket shape. Amounts are copied as returned; nothing is recomputed. */
export function toTicketBill(bill: PromoBill): TicketBill {
  const { baseCents, taxCents } = splitIncludedTax(toCents(bill.total), IVA_RATE_PCT);
  const lines = bill.orders
    .filter((o) => o.billable)
    .flatMap((o) => o.items as PromoItem[])
    .filter((i) => !i.cancelled);

  return {
    bill_number: bill.bill_number,
    status: bill.status,
    place_label: bill.place_label ?? bill.table_name ?? `Mesa ${bill.table_number}`,
    customer: bill.customer ? { name: bill.customer.name, tax_id: bill.customer.tax_id } : null,
    timestamp: bill.closed_at ?? bill.paid_at ?? new Date().toISOString(),
    lines: lines.map((i) => ({
      id: i.id,
      quantity: i.quantity,
      product_name: i.product_name,
      variant_name: i.variant_name,
      options: (i.options ?? []).map((o) => ({ value_name: o.value_name, qty: o.qty, price_modifier: o.price_modifier })),
      notes: i.notes,
      subtotal: i.subtotal,
      promo_discount: i.promo_discount,
      list_subtotal: i.list_subtotal,
    })),
    subtotal: bill.subtotal,
    promo_discount_total: bill.promo_discount_total ?? 0,
    discounts: bill.discounts.map((d) => ({ id: d.id, reason: d.reason, amount: d.amount })),
    total: bill.total,
    balance: bill.balance,
    tip_total: bill.tip_total,
    payments: bill.payments
      .filter((p) => p.status === "COMPLETED")
      .map((p) => ({
        id: p.id,
        label: p.reference ? `${PAYMENT_METHOD_LABEL[p.method]} · ${p.reference}` : PAYMENT_METHOD_LABEL[p.method],
        amount: p.amount,
        tip_amount: p.tip_amount,
        tendered_amount: p.method === "CASH" ? p.tendered_amount : null,
        change_amount: p.method === "CASH" ? p.change_amount : null,
      })),
    tax: { ratePct: IVA_RATE_PCT, base: fromCents(baseCents), tax: fromCents(taxCents) },
  };
}

/**
 * Nota de venta de UNA persona (cuentas separadas): solo sus platos, lo que
 * pagó y su nombre. Los pagos de un mismo cobro ("Varios métodos") comparten
 * la hora exacta, así que salen juntos en una sola nota. `null` si el pago no
 * existe o está anulado.
 */
export function toPersonTicket(bill: PromoBill, paymentId: string, notes: PaymentNote[]): TicketBill | null {
  const completed = bill.payments
    .filter((p) => p.status === "COMPLETED")
    .sort((a, b) => a.received_at.localeCompare(b.received_at));
  const target = completed.find((p) => p.id === paymentId);
  if (!target) return null;
  const mine = completed.filter((p) => p.received_at === target.received_at);
  const mineIds = new Set(mine.map((p) => p.id));
  const noteOf = new Map(notes.map((n) => [n.paymentId, n]));
  const charges = [...new Set(completed.map((p) => p.received_at))];
  const position = charges.indexOf(target.received_at) + 1;

  const paidBefore = new Map<string, number>();
  const units = new Map<string, number>();
  for (const p of completed) {
    const into = mineIds.has(p.id) ? units : p.received_at < target.received_at ? paidBefore : null;
    if (into) for (const i of noteOf.get(p.id)?.items ?? []) into.set(i.orderItemId, (into.get(i.orderItemId) ?? 0) + i.quantity);
  }

  const full = toTicketBill(bill);
  const itemsById = new Map(bill.orders.flatMap((o) => o.items as PromoItem[]).map((i) => [i.id, i]));
  const total = fromCents(mine.reduce((sum, p) => sum + toCents(p.amount), 0));
  const lines: TicketLine[] = full.lines
    .filter((l) => units.has(l.id))
    .map((l) => {
      const item = itemsById.get(l.id)!;
      const quantity = units.get(l.id)!;
      const before = paidBefore.get(l.id) ?? 0;
      const subtotal = splitItemAmount(item, before, quantity);
      const list = item.list_subtotal == null ? null : splitItemAmount({ ...item, subtotal: item.list_subtotal }, before, quantity);
      return {
        ...l,
        quantity,
        subtotal,
        list_subtotal: list,
        promo_discount: list === null ? null : fromCents(Math.max(0, toCents(list) - toCents(subtotal))),
      };
    });

  const equal = bill.split_mode === SPLIT_MODE.EQUAL;
  const part = equal ? `Parte ${position} de ${bill.split_parts}` : `Cuenta separada ${position}`;
  const sumCents = lines.reduce((sum, l) => sum + toCents(l.subtotal), 0);
  const gapCents = sumCents - toCents(total);
  if (lines.length === 0 || gapCents < 0) {
    lines.push({
      id: "share",
      quantity: 1,
      product_name: lines.length > 0 ? "Otros consumos de la mesa" : equal ? `Consumo de la mesa (${part.toLowerCase()})` : "Abono a la cuenta",
      notes: null,
      subtotal: fromCents(lines.length > 0 ? -gapCents : toCents(total)),
    });
  }
  const discounted = units.size > 0 && gapCents > 0;

  const payer = mine.map((p) => noteOf.get(p.id)?.payer).find(Boolean);
  const { baseCents, taxCents } = splitIncludedTax(toCents(total), IVA_RATE_PCT);
  const ids = new Set(mine.map((p) => p.id));
  return {
    ...full,
    status: "PAID",
    part_label: charges.length > 1 || bill.balance > 0 ? part : null,
    customer: payer ? { name: payer.name ?? "Consumidor final", tax_id: payer.tax_id } : null,
    timestamp: target.received_at,
    lines,
    subtotal: discounted ? fromCents(sumCents) : total,
    promo_discount_total: fromCents(lines.reduce((sum, l) => sum + toCents(l.promo_discount ?? 0), 0)),
    discounts: discounted ? [{ id: "share", reason: "de la cuenta", amount: fromCents(gapCents) }] : [],
    total,
    balance: 0,
    tip_total: fromCents(mine.reduce((sum, p) => sum + toCents(p.tip_amount), 0)),
    payments: full.payments.filter((p) => ids.has(p.id)),
    tax: { ratePct: IVA_RATE_PCT, base: fromCents(baseCents), tax: fromCents(taxCents) },
  };
}
