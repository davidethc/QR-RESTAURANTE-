"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { CalendarDays } from "lucide-react";
import {
  segmentedItemClass,
  segmentedListClass,
  type SegmentedControlSize,
} from "@/components/shared/segmented-control";

export type SalesRange = "hoy" | "7d" | "30d";

const RANGES: { value: SalesRange; label: string }[] = [
  { value: "hoy", label: "Hoy" },
  { value: "7d", label: "7 días" },
  { value: "30d", label: "30 días" },
];

export type SegmentedLinkOption = {
  href: string;
  label: ReactNode;
  active: boolean;
};

/**
 * Mismo aspecto que SegmentedControl pero navegando con <Link>: se usa
 * cuando las opciones son rutas reales (prefetch, abrir en pestaña nueva),
 * no un valor de estado. Por eso no es un radiogroup: es un <nav> con
 * enlaces y aria-current="page" en el activo.
 */
export function SegmentedLinks({
  options,
  ariaLabel,
  size = "md",
}: {
  options: SegmentedLinkOption[];
  ariaLabel: string;
  size?: SegmentedControlSize;
}) {
  return (
    <nav aria-label={ariaLabel} className={segmentedListClass()}>
      {options.map((option) => (
        <Link
          key={option.href}
          href={option.href}
          aria-current={option.active ? "page" : undefined}
          className={segmentedItemClass(option.active, size)}
        >
          {option.label}
        </Link>
      ))}
    </nav>
  );
}

export type SalesView = "resumen" | "notas" | "ganancias";

function salesHref(range: SalesRange, view: SalesView): string {
  const params = new URLSearchParams();
  if (range !== "hoy") params.set("range", range);
  if (view !== "resumen") params.set("vista", view);
  const q = params.toString();
  return q ? `/sales?${q}` : "/sales";
}

export function RangeTabs({ active, view = "resumen" }: { active: SalesRange; view?: SalesView }) {
  return (
    <div className="flex items-center gap-2">
      <CalendarDays className="size-4 text-muted-foreground" aria-hidden />
      <SegmentedLinks
        ariaLabel="Periodo"
        options={RANGES.map((r) => ({
          href: salesHref(r.value, view),
          label: r.label,
          active: r.value === active,
        }))}
      />
    </div>
  );
}

/** Resumen (cifras y gráficos), la lista de notas de venta o lo que de verdad queda. */
export function SalesViewTabs({ range, view, canProfit }: { range: SalesRange; view: SalesView; canProfit: boolean }) {
  return (
    <SegmentedLinks
      ariaLabel="Qué ver"
      options={[
        { href: salesHref(range, "resumen"), label: "Resumen", active: view === "resumen" },
        { href: salesHref(range, "notas"), label: "Notas de venta", active: view === "notas" },
        ...(canProfit ? [{ href: salesHref(range, "ganancias"), label: "Ganancias", active: view === "ganancias" }] : []),
      ]}
    />
  );
}
