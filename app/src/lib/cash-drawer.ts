import type { CashMovement, CashSessionSummary } from "@/types/billing";

export interface CashDrawer {
  opening: number;
  sales: number;
  tips: number;
  movements: CashMovement[];
  expected: number;
  /** Cobrado por otros medios: no está en el cajón. */
  elsewhere: { method: "CARD" | "TRANSFER" | "OTHER"; amount: number }[];
}

/**
 * De dónde sale "En el cajón": inicio + efectivo cobrado + entradas − salidas.
 * `null` si a esta persona no le toca ver lo esperado (corte a ciegas).
 */
export function cashDrawer(summary: CashSessionSummary): CashDrawer | null {
  const cash = summary.by_method?.find((m) => m.method === "CASH");
  if (!summary.can_see_expected || !cash) return null;
  return {
    opening: summary.opening_float ?? 0,
    sales: cash.payments_total,
    tips: cash.tips_total,
    movements: summary.movements ?? [],
    expected: cash.expected,
    elsewhere: (summary.by_method ?? []).flatMap((m) =>
      m.method !== "CASH" && m.payments_total + m.tips_total > 0
        ? [{ method: m.method, amount: m.payments_total + m.tips_total }]
        : []
    ),
  };
}
