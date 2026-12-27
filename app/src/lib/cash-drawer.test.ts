import { describe, expect, it } from "vitest";
import { cashDrawer } from "./cash-drawer";
import type { CashMethodSummary, CashMovement, CashSessionSummary } from "@/types/billing";

const method = (m: CashMethodSummary["method"], payments_total: number, expected: number, tips_total = 0): CashMethodSummary => ({
  method: m, payments_total, expected, tips_total, counted: null, difference: null,
});
const move = (type: CashMovement["type"], amount: number): CashMovement => ({
  id: `${type}${amount}`, type, amount, reason: type === "IN" ? "FLOAT_TOPUP" : "EXPENSE", description: null, created_by: null, created_at: "2026-12-27T17:00:00Z",
});
const session = (over: Partial<CashSessionSummary>): CashSessionSummary => ({
  id: "s", status: "OPEN", closed_at: null, can_see_expected: true, ...over,
});
/** Las filas que ve la persona tienen que dar el mismo total que la base. */
const total = (d: NonNullable<ReturnType<typeof cashDrawer>>) =>
  Math.round((d.opening + d.sales + d.tips + d.movements.reduce((n, m) => n + (m.type === "IN" ? m.amount : -m.amount), 0)) * 100) / 100;

describe("de dónde sale lo que hay en el cajón", () => {
  it("inicio más efectivo; la transferencia queda aparte", () => {
    const d = cashDrawer(session({
      opening_float: 53,
      by_method: [method("CASH", 430, 483), method("CARD", 0, 0), method("TRANSFER", 130, 130)],
    }))!;
    expect(d.opening).toBe(53);
    expect(total(d)).toBe(d.expected);
    expect(d.elsewhere).toEqual([{ method: "TRANSFER", amount: 130 }]);
  });

  it("suma entradas y propinas, y resta salidas", () => {
    const d = cashDrawer(session({
      opening_float: 0,
      by_method: [method("CASH", 253, 235.56, 2)],
      movements: [move("IN", 28.56), move("OUT", 48)],
    }))!;
    expect(total(d)).toBe(d.expected);
  });

  it("no muestra nada a quien cuenta a ciegas", () => {
    expect(cashDrawer(session({ can_see_expected: false, opening_float: 53 }))).toBeNull();
  });
});
