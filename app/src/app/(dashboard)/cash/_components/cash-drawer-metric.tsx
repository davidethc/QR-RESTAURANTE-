"use client";

import { useState } from "react";
import { Banknote } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { posPressable } from "@/components/shared/pos-tone";
import { StatusMetric } from "@/components/shared/status-strip";
import type { CashDrawer } from "@/lib/cash-drawer";
import { REASON_LABEL } from "@/lib/cash-labels";
import { PAYMENT_METHOD_LABEL } from "@/lib/payment-method-labels";
import { cn, formatPrice } from "@/lib/utils";

/** "En el cajón": al tocarlo muestra de dónde sale, empezando por el inicio de caja. */
export function CashDrawerMetric({ drawer, openedAt }: { drawer: CashDrawer; openedAt: string | null }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        title="Ver de dónde sale"
        className={cn(posPressable, "rounded-card text-left hover:brightness-[0.98]")}
      >
        <StatusMetric label="En el cajón · ver detalle" value={formatPrice(drawer.expected)} tone="money-in" icon={Banknote} />
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Qué hay en el cajón</DialogTitle>
            <DialogDescription>Solo billetes y monedas de este turno.</DialogDescription>
          </DialogHeader>

          <dl className="flex flex-col text-body">
            <Row label="Inicio de caja" hint={openedAt ? `Abierta a las ${openedAt}` : undefined} value={formatPrice(drawer.opening)} />
            <Row label="Cobrado en efectivo" value={`+ ${formatPrice(drawer.sales)}`} />
            {drawer.tips > 0 && <Row label="Propinas en efectivo" value={`+ ${formatPrice(drawer.tips)}`} />}
            {drawer.movements.map((m) => (
              <Row
                key={m.id}
                label={m.type === "IN" ? "Se metió" : "Se sacó"}
                hint={[REASON_LABEL[m.reason] ?? m.reason, m.description].filter(Boolean).join(" · ")}
                value={`${m.type === "IN" ? "+" : "−"} ${formatPrice(m.amount)}`}
              />
            ))}
            <div className="mt-1 flex items-baseline justify-between gap-4 rounded-control border border-money-in-border bg-money-in-soft px-3 py-3 font-semibold text-money-in-soft-foreground">
              <dt>Debe haber en el cajón</dt>
              <dd className="text-lead tabular-nums">{formatPrice(drawer.expected)}</dd>
            </div>
          </dl>

          {drawer.elsewhere.length > 0 && (
            <div className="flex flex-col gap-1 border-t border-border pt-3 text-body-sm text-muted-foreground">
              <p className="font-semibold text-foreground">Cobrado aparte, no está en el cajón</p>
              {drawer.elsewhere.map((m) => (
                <p key={m.method} className="flex justify-between gap-4">
                  <span>{PAYMENT_METHOD_LABEL[m.method]}</span>
                  <span className="tabular-nums">{formatPrice(m.amount)}</span>
                </p>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Row({ label, hint, value }: { label: string; hint?: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border px-3 py-2.5 last-of-type:border-b-0">
      <dt className="min-w-0">
        {label}
        {hint && <span className="block text-meta text-muted-foreground">{hint}</span>}
      </dt>
      <dd className="shrink-0 font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
