"use client";

import { useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Loader2, Plus } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { Button } from "@/components/ui/button";
import { TABLE_KIND } from "@/config/constants";
import { getBill } from "@/lib/actions/billing";
import { placeWithName } from "@/lib/place-label";
import type { Bill } from "@/types/billing";

// Como en "Nuevo pedido": la carta se descarga al tocar el botón, no con Caja.
const OrderBuilder = dynamic(() => import("./new-order/order-builder").then((m) => m.OrderBuilder), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center" role="status">
      <Loader2 className="size-8 animate-spin text-muted-foreground" aria-hidden />
      <span className="sr-only">Abriendo la carta…</span>
    </div>
  ),
});

/**
 * "Agregar producto" al cobrar: la misma carta a pantalla completa de "Nuevo
 * pedido" y de Mesas, pero lo elegido se suma a ESTA cuenta
 * (`add_items_to_bill`). Al final se decide si va a cocina o si ya se entregó.
 *
 * Va en un diálogo propio porque el cobro a veces ya está dentro de una hoja
 * (Pedidos, Mesas, teléfono) y esa hoja retiene el foco.
 */
export function ChargeProductPicker({ bill, onAdded }: { bill: Bill; onAdded: (bill: Bill) => void }) {
  const [open, setOpen] = useState(false);
  // Un envío que falló pudo haber llegado (wifi): al salir se relee la cuenta
  // para que nadie agregue lo mismo otra vez.
  const uncertain = useRef(false);

  function close() {
    setOpen(false);
    if (!uncertain.current) return;
    uncertain.current = false;
    void getBill(bill.id).then((r) => r.ok && onAdded(r.data));
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-12 border-2 border-money-in-border bg-money-in-soft px-4 text-body-sm font-semibold text-money-in-soft-foreground hover:bg-money-in-soft/70"
        onClick={() => setOpen(true)}
      >
        <Plus className="h-4 w-4" /> Agregar producto
      </Button>

      <DialogPrimitive.Root open={open}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Content
            data-caja
            aria-describedby={undefined}
            className="fixed inset-0 z-50 bg-background outline-none"
            // Escape lo maneja el constructor: pregunta antes de perder lo elegido.
            onEscapeKeyDown={(e) => e.preventDefault()}
          >
            <DialogPrimitive.Title className="sr-only">Agregar a la cuenta de {placeWithName(bill)}</DialogPrimitive.Title>
            <OrderBuilder
              bill={{
                id: bill.id,
                label: placeWithName(bill),
                channel: bill.table_kind === TABLE_KIND.COUNTER ? null : "pos.tables",
                onUncertain: () => {
                  uncertain.current = true;
                },
                onAdded: (next) => {
                  uncertain.current = false;
                  onAdded(next);
                },
              }}
              onClose={close}
            />
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
