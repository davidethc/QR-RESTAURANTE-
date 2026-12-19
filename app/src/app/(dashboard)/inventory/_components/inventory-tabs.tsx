"use client";

import { useLayoutEffect, useRef } from "react";
import { SegmentedLinks } from "../../sales/_components/range-tabs";

export type InventoryTab = "stock" | "compras" | "recetas" | "conteo" | "proveedores" | "agotados";

const TABS: { id: InventoryTab; label: string; href: string }[] = [
  { id: "stock", label: "Stock", href: "/inventory" },
  { id: "compras", label: "Compras", href: "/inventory/compras" },
  { id: "recetas", label: "Recetas", href: "/inventory/recetas" },
  { id: "conteo", label: "Conteo", href: "/inventory/conteo" },
  { id: "proveedores", label: "Proveedores", href: "/inventory/proveedores" },
  { id: "agotados", label: "Agotados", href: "/availability" },
];

/**
 * Las partes del inventario. Antes de activarlo solo hay dos: el arranque
 * guiado y los agotados, que funcionan con o sin inventario.
 */
export function InventoryTabs({ active, started = true }: { active: InventoryTab; started?: boolean }) {
  const tabs = started
    ? TABS
    : [{ ...TABS[0], label: "Empezar inventario" }, TABS[TABS.length - 1]];
  const scroller = useRef<HTMLDivElement>(null);

  // En teléfono no caben todas: la activa siempre queda a la vista.
  useLayoutEffect(() => {
    const box = scroller.current;
    const current = box?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!box || !current) return;
    box.scrollLeft = current.offsetLeft - (box.clientWidth - current.offsetWidth) / 2;
  }, [active]);

  return (
    <div ref={scroller} className="relative -mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
      <div className="w-max">
        <SegmentedLinks
          ariaLabel="Partes del inventario"
          options={tabs.map((t) => ({ href: t.href, label: t.label, active: t.id === active }))}
        />
      </div>
    </div>
  );
}
