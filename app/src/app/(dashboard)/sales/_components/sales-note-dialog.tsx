"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Loader2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CustomerPicker } from "@/components/customers/customer-picker";
import { CustomerTicket } from "@/components/print/customer-ticket";
import { toTicketBill } from "@/components/print/to-ticket-bill";
import { getBill } from "@/lib/actions/billing";
import { notify } from "@/lib/notifications";
import { downloadTicketPdf } from "@/lib/ticket-pdf";
import type { Bill } from "@/types/billing";
import type { PrintingSettings } from "@/types/printing";

/**
 * Detalle de una nota de venta: el mismo ticket que se imprime, con
 * "Imprimir" (impresora de caja), "PDF" (para guardar o enviar) y, para el
 * administrador, a nombre de quién va.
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
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-4 p-5 sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle className="text-title-sm">
            {current ? `Nota de venta #${current.bill_number}` : "Nota de venta"}
          </DialogTitle>
          <DialogDescription className="text-body-sm">{current ? current.place_label : "Cargando…"}</DialogDescription>
        </DialogHeader>

        {!current ? (
          <div className="flex min-h-48 items-center justify-center" role="status">
            {error ? (
              <p role="alert" className="text-body-sm text-money-out-soft-foreground">{error}</p>
            ) : (
              <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden />
            )}
          </div>
        ) : (
          <>
            {canSetCustomer && (
              <CustomerPicker
                bill={current}
                onBillChange={(b) => {
                  setBill(b);
                  router.refresh();
                }}
              />
            )}
            <div className="min-h-0 flex-1 overflow-y-auto rounded-card bg-secondary/50 p-3">
              <div className="mx-auto max-w-[320px]">
                <CustomerTicket settings={settings} bill={toTicketBill(current)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button asChild variant="outline" className="h-12 text-body font-semibold">
                <Link href={`/cash/ticket/${current.id}?print=1`} target="_blank" rel="noopener noreferrer">
                  <Printer aria-hidden /> Imprimir
                </Link>
              </Button>
              <Button className="h-12 text-body font-semibold" disabled={pdfPending} onClick={pdf}>
                {pdfPending ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />} PDF
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
