import { describe, expect, it } from "vitest";
import { computeChargeAmounts } from "./use-charge-amounts";
import type { Bill, BillItem } from "@/types/billing";

function item(id: string, quantity: number, unit_price: number, subtotal: number): BillItem {
  return { id, product_id: null, product_name: id, quantity, unit_price, subtotal, notes: null };
}

function bill(items: BillItem[], extra: Partial<Bill> = {}): Bill {
  const total = items.reduce((s, i) => s + i.subtotal, 0);
  return {
    split_mode: "ITEMS",
    balance: total,
    next_equal_share: null,
    items_paid_qty: {},
    orders: [{ id: "o1", order_number: 1, status: "DELIVERED", total, created_at: "", billable: true, items }],
    ...extra,
  } as Bill;
}

describe("computeChargeAmounts — pay by item", () => {
  it("without promo suggests quantity × unit price", () => {
    const b = bill([item("a", 2, 3, 6), item("b", 1, 4, 4)]);
    const r = computeChargeAmounts(b, { a: 2 });
    expect(r.suggestedAmount).toBe(6);
    expect(r.paymentItems).toEqual([{ order_item_id: "a", quantity: 2 }]);
  });

  it("with a 2x1 promo suggests the net subtotal, not the list price", () => {
    // 2 × $2.50 with 10% + 2x1: list $5.00, the line pays $2.25.
    const b = bill([item("a", 2, 2.5, 2.25), item("b", 1, 4, 4)]);
    expect(computeChargeAmounts(b, { a: 2 }).suggestedAmount).toBe(2.25);
    expect(computeChargeAmounts(b, { a: 2, b: 1 }).suggestedAmount).toBe(6.25);
  });

  it("partially paid line: the remaining units absorb the rounding", () => {
    // 3 units for $10.00 net; one unit already paid ($3.33) → $6.67 left.
    const b = bill([item("a", 3, 4, 10)], { items_paid_qty: { a: 1 }, balance: 6.67 });
    const r = computeChargeAmounts(b, { a: 2 });
    expect(r.remainingByItem).toEqual({ a: 2 });
    expect(r.paymentItems).toEqual([{ order_item_id: "a", quantity: 2 }]);
    expect(r.suggestedAmount).toBe(6.67);
  });

  it("is capped at the balance (manual discounts on top) and skips paid lines", () => {
    const b = bill([item("a", 2, 3, 6)], { balance: 5 });
    expect(computeChargeAmounts(b, { a: 2 }).suggestedAmount).toBe(5);
    const paid = bill([item("a", 2, 3, 6)], { items_paid_qty: { a: 2 } });
    expect(computeChargeAmounts(paid, { a: 2 })).toMatchObject({ paymentItems: undefined, suggestedAmount: 0 });
  });
});

describe("computeChargeAmounts — separate accounts", () => {
  it("charges only the units this person had", () => {
    const b = bill([item("beer", 3, 4, 12), item("cuy", 1, 20, 20)]);
    const r = computeChargeAmounts(b, { beer: 1 });
    expect(r.suggestedAmount).toBe(4);
    expect(r.paymentItems).toEqual([{ order_item_id: "beer", quantity: 1 }]);
    expect(computeChargeAmounts(b, { beer: 9 }).paymentItems).toEqual([{ order_item_id: "beer", quantity: 3 }]);
  });

  it("shares a bill discount in proportion and the last person closes the balance", () => {
    // $30.00 with 10% off: $27.00.
    const discounts = [{ order_item_id: null, amount: 3 }] as Bill["discounts"];
    const b = bill([item("a", 1, 20, 20), item("b", 1, 10, 10)], { subtotal: 30, total: 27, balance: 27, discounts });
    expect(computeChargeAmounts(b, { a: 1 }).suggestedAmount).toBe(18);
    const rest = { ...b, balance: 9, items_paid_qty: { a: 1 } } as Bill;
    expect(computeChargeAmounts(rest, { b: 1 }).suggestedAmount).toBe(9);
  });

  it("a discount on one dish only lowers whoever had it", () => {
    const discounts = [{ order_item_id: "a", amount: 5 }] as Bill["discounts"];
    const b = bill([item("a", 1, 20, 20), item("b", 1, 10, 10)], { subtotal: 30, total: 25, balance: 25, discounts });
    expect(computeChargeAmounts(b, { a: 1 }).suggestedAmount).toBe(15);
    expect(computeChargeAmounts(b, { b: 1 }).suggestedAmount).toBe(10);
  });

  it("ignores cancelled lines", () => {
    const b = bill([{ ...item("a", 1, 20, 20), cancelled: true }, item("b", 1, 10, 10)], { balance: 10 });
    expect(computeChargeAmounts(b, { a: 1, b: 1 })).toMatchObject({ suggestedAmount: 10, paymentItems: [{ order_item_id: "b", quantity: 1 }] });
  });
});

describe("computeChargeAmounts — other modes keep their behavior", () => {
  it("NONE suggests the balance and EQUAL the next share", () => {
    const items = [item("a", 2, 3, 6)];
    expect(computeChargeAmounts(bill(items, { split_mode: "NONE" }), { a: 2 })).toMatchObject({ suggestedAmount: 6, paymentItems: undefined });
    expect(computeChargeAmounts(bill(items, { split_mode: "EQUAL", next_equal_share: 3 }), {}).suggestedAmount).toBe(3);
    expect(computeChargeAmounts(null, {})).toEqual({ remainingByItem: {}, paymentItems: undefined, suggestedAmount: 0 });
  });
});
