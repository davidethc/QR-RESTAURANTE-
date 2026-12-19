"use client";

import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TABLE_KIND } from "@/config/constants";
import { addItemsToBill, getBill } from "@/lib/actions/billing";
import { notify } from "@/lib/notifications";
import { placeWithName } from "@/lib/place-label";
import type { Bill } from "@/types/billing";
import { BuilderDialog } from "./new-order/builder-dialog";

/**
 * "Agregar producto" al cobrar: la misma carta a pantalla completa de "Nuevo
 * pedido" y de Mesas, pero lo elegido se suma a ESTA cuenta
 * (`add_items_to_bill`). Al final se decide si va a cocina o si ya se entregó.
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

      {open && (
        <BuilderDialog
          onClose={close}
          target={{
            title: `Agregar a ${placeWithName(bill)}`,
            channel: bill.table_kind === TABLE_KIND.COUNTER ? null : "pos.tables",
            submit: async ({ lines, sendToKitchen, requestId }) => {
              const r = await addItemsToBill({ billId: bill.id, items: lines, idempotencyKey: requestId, sendToKitchen });
              uncertain.current = !r.ok;
              if (!r.ok) {
                notify.error(r.error);
                return false;
              }
              notify.success(
                r.data.replayed
                  ? "Esos productos ya estaban agregados"
                  : sendToKitchen
                    ? "Agregado a la cuenta y enviado a cocina"
                    : "Agregado a la cuenta"
              );
              onAdded(r.data);
              return true;
            },
          }}
        />
      )}
    </>
  );
}
