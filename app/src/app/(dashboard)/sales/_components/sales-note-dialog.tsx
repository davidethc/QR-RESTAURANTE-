"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Loader2, Printer, UtensilsCrossed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CustomerPicker } from "@/components/customers/customer-picker";
import { CustomerTicket } from "@/components/print/customer-ticket";
import { toTicketBill } from "@/components/print/to-ticket-bill";
import { getBill } from "@/lib/actions/billing";
import { formatClock, formatShortDate } from "@/lib/customers";
import { notify } from "@/lib/notifications";
import { plural } from "@/lib/panel";
import { PAYMENT_METHOD_LABEL } from "@/lib/payment-method-labels";
import { downloadTicketPdf } from "@/lib/ticket-pdf";
import { cn, formatPrice } from "@/lib/utils";
import type { Bill, BillItem, BillPayment } from "@/types/billing";
import type { PrintingSettings } from "@/types/printing";

/**
 * Detalle de una venta: qué pidió, cómo pagó y a nombre de quién va. En la
 * compu se ve al lado la nota tal como sale impresa. Abajo, Imprimir
 * (impresora de caja) y PDF (para guardar o enviar).
 */
export function SalesNoteDialog({
  billId,
  settings,
  canSetCustomer,
  onOpenChange,
}: {
  billId: string | null;
  settings: PrintingSettings;
  canSetCustomer: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [bill, setBill] = useState<Bill | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pdfPending, startPdf] = useTransition();

  useEffect(() => {
    if (!billId) return;
    let alive = true;
    getBill(billId).then((r) => {
      if (!alive) return;
      if (r.ok) {
        setBill(r.data);
        setError(null);
      } else {
        setError(r.error);
      }
    });
    return () => {
      alive = false;
    };
  }, [billId]);

  const current = bill && bill.id === billId ? bill : null;
  const timeZone = settings.restaurant.timezone;
  const paidAt = current ? (current.closed_at ?? current.paid_at ?? current.opened_at) : null;

  function pdf() {
    if (!current) return;
    startPdf(async () => {
      try {
        await downloadTicketPdf(settings, toTicketBill(current));
      } catch {
        notify.error("No se pudo crear el PDF. Intenta de nuevo.");
      }
    });
  }

  return (
    <Dialog open={billId !== null} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-md lg:max-w-4xl">
        <DialogHeader className="border-b border-border px-5 py-4 pr-12 text-left">
          <DialogTitle className="text-title-sm font-bold">
            {current ? `Venta #${current.bill_number} · ${current.place_label}` : "Venta"}
          </DialogTitle>
          <DialogDescription className="text-body-sm">
            {current && paidAt ? `Cobrada el ${formatShortDate(paidAt, timeZone)} a las ${formatClock(paidAt, timeZone)}` : "Cargando…"}
          </DialogDescription>
        </DialogHeader>

        {!current ? (
          <div className="flex min-h-64 items-center justify-center p-5" role="status">
            {error ? (
              <p role="alert" className="text-body-sm text-money-out-soft-foreground">{error}</p>
            ) : (
              <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden />
            )}
          </div>
        ) : (
          <>
            <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_22rem] lg:overflow-hidden">
              <div className="flex min-w-0 flex-col gap-5 p-5 lg:overflow-y-auto">
                {canSetCustomer && (
                  <CustomerPicker
                    bill={current}
                    onBillChange={(b) => {
                      setBill(b);
                      router.refresh();
                    }}
                  />
                )}
                <SoldItems bill={current} />
                <Totals bill={current} />
                <Payments payments={current.payments.filter((p) => p.status === "COMPLETED")} timeZone={timeZone} />
              </div>
              <aside aria-label="Nota de venta impresa" className="hidden overflow-y-auto border-l border-border bg-secondary/60 p-5 lg:block">
                <CustomerTicket settings={settings} bill={toTicketBill(current)} />
              </aside>
            </div>
            <div className="grid grid-cols-2 gap-2 border-t border-border p-4 lg:flex lg:justify-end">
              <Button className="h-12 text-body font-semibold lg:order-2 lg:px-8" asChild>
                <Link href={`/cash/ticket/${current.id}?print=1`} target="_blank" rel="noopener noreferrer">
                  <Printer aria-hidden /> Imprimir
                </Link>
              </Button>
              <Button variant="outline" className="h-12 text-body font-semibold lg:px-6" disabled={pdfPending} onClick={pdf}>
                {pdfPending ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />} PDF
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className="mb-1 text-body-sm font-semibold text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

function SoldItems({ bill }: { bill: Bill }) {
  const items = bill.orders.filter((o) => o.billable).flatMap((o) => o.items).filter((i) => !i.cancelled);
  const units = items.reduce((sum, i) => sum + i.quantity, 0);
  return (
    <Block title={`Qué pidió (${plural(units, "plato", "platos")})`}>
      <ul className="divide-y divide-border">
        {items.map((i) => (
          <li key={i.id} className="flex items-start gap-3 py-2.5">
            <ItemPhoto item={i} />
            <div className="min-w-0 flex-1">
              <p className="text-body text-foreground">
                <strong className="font-bold tabular-nums">{i.quantity}×</strong> {i.product_name}
                {i.variant_name && <span className="text-muted-foreground"> · {i.variant_name}</span>}
              </p>
              {i.options && i.options.length > 0 && (
                <p className="text-meta text-muted-foreground">
                  {i.options.map((o) => (o.qty > 1 ? `${o.qty}× ${o.value_name}` : o.value_name)).join(", ")}
                </p>
              )}
              {i.notes && <p className="text-meta text-attention-soft-foreground">{i.notes}</p>}
            </div>
            <span className="shrink-0 text-body font-semibold tabular-nums text-foreground">{formatPrice(Number(i.subtotal))}</span>
          </li>
        ))}
      </ul>
    </Block>
  );
}

function ItemPhoto({ item }: { item: BillItem }) {
  return (
    <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-control bg-secondary text-muted-foreground">
      {item.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element -- miniatura de 44 px ya optimizada al subirla
        <img src={item.image_url} alt="" className="size-full object-cover" loading="lazy" />
      ) : (
        <UtensilsCrossed className="size-4" aria-hidden />
      )}
    </span>
  );
}

function Totals({ bill }: { bill: Bill }) {
  const hasDiscount = Number(bill.discount_total) > 0;
  const tip = Number(bill.tip_total);
  return (
    <dl className="flex flex-col gap-1.5 rounded-card bg-secondary/60 px-4 py-3">
      {hasDiscount && <TotalLine label="Subtotal" value={formatPrice(Number(bill.subtotal))} />}
      {hasDiscount && <TotalLine label="Descuento" value={`− ${formatPrice(Number(bill.discount_total))}`} />}
      <TotalLine label="Total" value={formatPrice(Number(bill.total))} strong />
      {tip > 0 && <TotalLine label="Propina aparte" value={formatPrice(tip)} />}
    </dl>
  );
}

function TotalLine({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3 tabular-nums", strong ? "text-title-sm font-bold text-foreground" : "text-body-sm text-muted-foreground")}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function Payments({ payments, timeZone }: { payments: BillPayment[]; timeZone: string }) {
  if (payments.length === 0) return null;
  return (
    <Block title="Cómo pagó">
      <ul className="divide-y divide-border">
        {payments.map((p) => {
          const detail = [
            formatClock(p.received_at, timeZone),
            p.reference && `Comprobante ${p.reference}`,
            p.method === "CASH" && p.tendered_amount !== null && `Entregó ${formatPrice(Number(p.tendered_amount))}`,
            p.method === "CASH" && Number(p.change_amount) > 0 && `vuelto ${formatPrice(Number(p.change_amount))}`,
          ].filter(Boolean);
          return (
            <li key={p.id} className="flex items-start justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="text-body text-foreground">{PAYMENT_METHOD_LABEL[p.method]}</p>
                <p className="text-meta text-muted-foreground">{detail.join(" · ")}</p>
              </div>
              <span className="shrink-0 text-body font-semibold tabular-nums text-foreground">{formatPrice(Number(p.amount))}</span>
            </li>
          );
        })}
      </ul>
    </Block>
  );
}
