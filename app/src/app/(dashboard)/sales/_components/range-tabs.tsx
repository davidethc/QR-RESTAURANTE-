import Link from "next/link";
import type { ReactNode } from "react";
import { segmentedItemClass, segmentedListClass } from "@/components/shared/segmented-classes";
import type { PanelRange } from "@/lib/panel";

export type SegmentedLinkOption = { href: string; label: ReactNode; active: boolean };

/**
 * Mismo aspecto que SegmentedControl pero navegando con <Link>: se usa
 * cuando las opciones son rutas reales, no un valor de estado. Por eso es un
 * <nav> con aria-current="page" en la activa y no un radiogroup.
 */
export function SegmentedLinks({ options, ariaLabel }: { options: SegmentedLinkOption[]; ariaLabel: string }) {
  return (
    <nav aria-label={ariaLabel} className={segmentedListClass()}>
      {options.map((option) => (
        <Link
          key={option.href}
          href={option.href}
          aria-current={option.active ? "page" : undefined}
          className={segmentedItemClass(option.active)}
        >
          {option.label}
        </Link>
      ))}
    </nav>
  );
}

export type SalesView = "ventas" | "platos" | "ganancias";

function salesHref(range: PanelRange, view: SalesView): string {
  const params = new URLSearchParams();
  if (range !== "hoy") params.set("range", range);
  if (view !== "ventas") params.set("vista", view);
  const q = params.toString();
  return q ? `/sales?${q}` : "/sales";
}

/** La lista de ventas, los platos y las formas de pago, o lo que de verdad queda. */
export function SalesViewTabs({ range, view, canProfit }: { range: PanelRange; view: SalesView; canProfit: boolean }) {
  return (
    <SegmentedLinks
      ariaLabel="Qué ver"
      options={[
        { href: salesHref(range, "ventas"), label: "Ventas", active: view === "ventas" },
        { href: salesHref(range, "platos"), label: "Platos y pagos", active: view === "platos" },
        ...(canProfit ? [{ href: salesHref(range, "ganancias"), label: "Ganancias", active: view === "ganancias" }] : []),
      ]}
    />
  );
}
