import { describe, expect, it } from "vitest";
import type { Bill, PaymentNote } from "@/types/billing";
import { toPersonTicket } from "./to-ticket-bill";

const item = (id: string, name: string, quantity: number, subtotal: number) => ({
  id, product_id: id, product_name: name, quantity, unit_price: subtotal / quantity, subtotal, notes: null,
});
const pay = (id: string, amount: number, at: string, over: object = {}) => ({
  id, method: "CASH", amount, tip_amount: 0, tendered_amount: amount, change_amount: 0, reference: null, status: "COMPLETED", received_at: at, ...over,
});

function bill(over: object = {}): Bill {
  return {
    bill_number: 12, status: "CLOSED", table_number: 1, table_name: "Mesa 1", place_label: "Mesa 1",
    orders: [{ id: "o1", billable: true, items: [item("cuy", "Cuy", 1, 20), item("beer", "Cerveza", 3, 12)] }],
    subtotal: 32, total: 32, balance: 0, tip_total: 0, split_mode: "ITEMS", split_parts: 1, discounts: [],
    payments: [pay("p1", 24, "2026-12-19T18:00:00Z"), pay("p2", 8, "2026-12-19T18:05:00Z")],
    items_paid_qty: {}, paid_at: null, closed_at: "2026-12-19T18:05:00Z", customer: { id: "c", name: "Mesa entera", tax_id: "1" },
    ...over,
  } as unknown as Bill;
}
const notes: PaymentNote[] = [
  { paymentId: "p1", number: 1, payer: { name: "Ana", tax_id: "1104" }, items: [{ orderItemId: "cuy", quantity: 1 }, { orderItemId: "beer", quantity: 1 }] },
  { paymentId: "p2", number: 2, payer: { name: "Luis", tax_id: null }, items: [{ orderItemId: "beer", quantity: 2 }] },
];

describe("toPersonTicket", () => {
  it("shows only that person's dishes, name and payment", () => {
    const ana = toPersonTicket(bill(), "p1", notes)!;
    expect(ana.customer).toEqual({ name: "Ana", tax_id: "1104" });
    expect(ana.lines.map((l) => [l.product_name, l.quantity, l.subtotal])).toEqual([["Cuy", 1, 20], ["Cerveza", 1, 4]]);
    expect(ana).toMatchObject({ total: 24, subtotal: 24, discounts: [], part_label: "Cuenta separada 1" });
    expect(ana.payments.map((p) => p.id)).toEqual(["p1"]);
    const luis = toPersonTicket(bill(), "p2", notes)!;
    expect(luis).toMatchObject({ total: 8, part_label: "Cuenta separada 2" });
    expect(luis.lines).toHaveLength(1);
  });

  it("joins the methods of one charge and ignores the bill's own customer", () => {
    const at = "2026-12-19T18:00:00Z";
    const b = bill({ payments: [pay("p1", 20, at), pay("p1b", 4, at, { method: "CARD" }), pay("p2", 8, "2026-12-19T18:05:00Z")] });
    const t = toPersonTicket(b, "p1b", [notes[0]!, { paymentId: "p1b", number: 2, payer: null, items: [] }])!;
    expect(t.total).toBe(24);
    expect(t.payments).toHaveLength(2);
    expect(t.customer?.name).toBe("Ana");
    expect(toPersonTicket(b, "p2", [])!.customer).toBeNull();
  });

  it("shows the shared discount so the lines still add up to the total", () => {
    const b = bill({ total: 28.8, payments: [pay("p1", 21.6, "2026-12-19T18:00:00Z"), pay("p2", 7.2, "2026-12-19T18:05:00Z")] });
    expect(toPersonTicket(b, "p1", notes)).toMatchObject({ subtotal: 24, total: 21.6, discounts: [{ amount: 2.4 }] });
  });

  it("equal parts have one line for the share", () => {
    const b = bill({ split_mode: "EQUAL", split_parts: 2, payments: [pay("p1", 16, "2026-12-19T18:00:00Z"), pay("p2", 16, "2026-12-19T18:05:00Z")] });
    const t = toPersonTicket(b, "p2", [])!;
    expect(t.part_label).toBe("Parte 2 de 2");
    expect(t.lines).toEqual([expect.objectContaining({ quantity: 1, subtotal: 16, product_name: "Consumo de la mesa (parte 2 de 2)" })]);
  });

  it("a voided or unknown payment has no note", () => {
    const b = bill({ payments: [pay("p1", 24, "2026-12-19T18:00:00Z", { status: "VOIDED" })] });
    expect(toPersonTicket(b, "p1", notes)).toBeNull();
    expect(toPersonTicket(b, "zz", notes)).toBeNull();
  });
});
