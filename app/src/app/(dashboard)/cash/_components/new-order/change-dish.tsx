"use client";

import { useState, useTransition } from "react";
import { ChefHat, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { QuantityStepper } from "@/components/shared/quantity-stepper";
import { useIdempotencyKey } from "@/hooks/use-idempotency-key";
import { changeOrderItem } from "@/lib/actions/orders";
import { notify } from "@/lib/notifications";
import { cn, formatPrice } from "@/lib/utils";
import type { PromotionChannel } from "@/types/promotions";
import { BuilderDialog } from "./builder-dialog";

/** Plato ya enviado que se cambia o se quita. */
export interface SentDish {
  id: string;
  name: string;
  quantity: number;
  /** Lo que vale hoy la línea completa en la cuenta. */
  amount: number;
}

/** "Cambiar": sale este plato y entra otro de la carta, en un solo paso. */
export function SwapDish({
  dish,
  place,
  channel,
  onClose,
  onDone,
}: {
  dish: SentDish;
  /** "Mesa 6 · Lucía". */
  place: string;
  channel: PromotionChannel | null;
  onClose: () => void;
  onDone: () => void;
}) {
  return (
    <BuilderDialog
      onClose={onClose}
      target={{
        title: `Cambiar ${dish.name} · ${place}`,
        channel,
        outgoing: { name: dish.name, quantity: dish.quantity, amount: dish.amount },
        submit: async ({ lines, outgoingQuantity, sendToKitchen, requestId }) => {
          const r = await changeOrderItem({
            orderItemId: dish.id,
            quantity: outgoingQuantity,
            newItem: lines[0],
            notifyKitchen: sendToKitchen,
            requestId,
          });
          if (!r.ok) {
            notify.error(r.error);
            return false;
          }
          notify.success(sendToKitchen ? "Plato cambiado · aviso enviado a cocina" : "Plato cambiado");
          onDone();
          return true;
        },
      }}
    />
  );
}

const REASONS = ["Ya no lo quiere", "Se acabó", "Nos equivocamos", "Se demoró"];

/** "Quitar": saca todas las unidades o solo algunas, con un motivo de un toque. */
export function RemoveDish({ dish, onClose, onDone }: { dish: SentDish; onClose: () => void; onDone: () => void }) {
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState(REASONS[0]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const key = useIdempotencyKey(JSON.stringify([dish.id, quantity, reason]));

  function submit(notifyKitchen: boolean) {
    setError(null);
    start(async () => {
      const r = await changeOrderItem({ orderItemId: dish.id, quantity, reason, notifyKitchen, requestId: key.get() });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      notify.success(notifyKitchen ? "Plato quitado · aviso enviado a cocina" : "Plato quitado de la cuenta");
      onDone();
      onClose();
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            Quitar {quantity} × {dish.name}
          </DialogTitle>
          <DialogDescription>Baja {formatPrice((dish.amount / dish.quantity) * quantity)} de la cuenta.</DialogDescription>
        </DialogHeader>

        {dish.quantity > 1 && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-body-sm font-semibold">¿Cuántos de los {dish.quantity}?</span>
            <QuantityStepper min={1} max={dish.quantity} label={`${dish.name} que se quitan`} value={quantity} onChange={setQuantity} />
          </div>
        )}

        <div role="radiogroup" aria-label="Motivo" className="grid grid-cols-2 gap-2">
          {REASONS.map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={r === reason}
              onClick={() => setReason(r)}
              className={cn(
                "min-h-12 rounded-control border-2 px-3 text-body-sm font-semibold",
                r === reason ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground hover:bg-muted"
              )}
            >
              {r}
            </button>
          ))}
        </div>

        {error && (
          <p role="alert" className="text-body-sm font-medium text-destructive">
            {error}
          </p>
        )}

        <DialogFooter className="flex-col gap-2 sm:flex-col sm:space-x-0">
          <Button type="button" variant="destructive" className="min-h-13 w-full text-body font-semibold" disabled={pending} onClick={() => submit(true)}>
            {pending ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <ChefHat className="size-5" aria-hidden />}
            Quitar y avisar a cocina
          </Button>
          <Button type="button" variant="outline" className="min-h-12 w-full text-body-sm font-semibold" disabled={pending} onClick={() => submit(false)}>
            Solo corregir la cuenta
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
