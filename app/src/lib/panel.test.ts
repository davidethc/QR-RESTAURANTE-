import { describe, expect, it } from "vitest";
import type { Purchase } from "@/types/inventory";
import { dayRows, methodsText, parsePanelRange, plural, purchaseTotals } from "./panel";

const tz = { timezone: "America/Guayaquil", cutoff: "04:00:00" };
const purchase = (p: Partial<Purchase>) => ({ status: "POSTED", paid_at: "2026-12-18T12:00:00Z", ...p }) as Purchase;

describe("dayRows", () => {
  it("rellena los días sin ventas y junta compras y cuentas", () => {
    const rows = dayRows({
      from: "2026-12-30",
      to: "2027-01-01",
      sales: [{ date: "2026-12-30", total: 40 }],
      purchases: [
        purchase({ purchased_on: "2026-12-31", total: 25 }),
        purchase({ purchased_on: "2026-12-31", total: 99, status: "VOID" }),
        purchase({ purchased_on: "2026-12-01", total: 99 }),
      ],
      // 01:30 del 31 en Ecuador: todavía es el día de trabajo del 30.
      notes: [{ at: "2026-12-31T06:30:00Z" }, { at: "2026-12-30T18:00:00Z" }],
      ...tz,
    });
    expect(rows).toEqual([
      { date: "2026-12-30", sales: 40, purchases: 0, count: 2 },
      { date: "2026-12-31", sales: 0, purchases: 25, count: 0 },
      { date: "2027-01-01", sales: 0, purchases: 0, count: 0 },
    ]);
  });
});

describe("purchaseTotals", () => {
  it("suma las del periodo y lo que se debe de cualquier fecha", () => {
    const rows = [
      purchase({ purchased_on: "2026-12-18", total: 60 }),
      purchase({ purchased_on: "2026-12-19", total: 24, paid_at: null }),
      purchase({ purchased_on: "2026-11-01", total: 10, paid_at: null }),
      purchase({ purchased_on: "2026-12-19", total: 500, paid_at: null, status: "VOID" }),
    ];
    expect(purchaseTotals(rows, "2026-12-18", "2026-12-19")).toEqual({ count: 2, total: 84, owedCount: 2, owedTotal: 34 });
  });
});

describe("textos", () => {
  it("periodo, plural y forma de pago", () => {
    expect(parsePanelRange("7d").days).toBe(7);
    expect(parsePanelRange("algo").value).toBe("hoy");
    expect(plural(1, "nota", "notas")).toBe("1 nota");
    expect(plural(0, "nota", "notas")).toBe("0 notas");
    expect(methodsText(["CASH", "TRANSFER"])).toBe("Efectivo + Transferencia");
    expect(methodsText([])).toBe("Sin pago");
  });
});
