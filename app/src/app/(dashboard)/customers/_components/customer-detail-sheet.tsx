"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, Mail, MapPin, Pencil, Phone, Printer, ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { CustomerAvatar } from "@/components/customers/customer-avatar";
import { CustomerFormDialog } from "@/components/customers/customer-form-dialog";
import { getCustomerDetail } from "@/lib/actions/customers";
import { formatClock, formatShortDate } from "@/lib/customers";
import { ID_TYPE_LABEL } from "@/lib/ecuador-id";
import { formatPrice } from "@/lib/utils";
import type { CustomerDetail } from "@/types/customers";

/** Ficha del cliente: sus datos, cuánto consumió y sus notas de venta. */
export function CustomerDetailSheet({
  restaurantId,
  customerId,
  timeZone,
  onOpenChange,
  onSaved,
}: {
  restaurantId: string;
  customerId: string | null;
  timeZone: string;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!customerId) return;
    let alive = true;
    getCustomerDetail(customerId).then((r) => {
      if (!alive) return;
      if (r.ok) {
        setDetail(r.data);
        setError(null);
      } else {
        setError(r.error);
      }
    });
    return () => {
      alive = false;
    };
  }, [customerId, version]);

  const current = detail && detail.id === customerId ? detail : null;
  const total = current?.bills.reduce((s, b) => s + Number(b.total), 0) ?? 0;

  return (
    <>
      <Sheet open={customerId !== null} onOpenChange={onOpenChange}>
        <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
          {!current ? (
            <div className="flex flex-1 items-center justify-center p-6" role="status">
              <SheetTitle className="sr-only">Cliente</SheetTitle>
              <SheetDescription className="sr-only">Cargando la ficha del cliente</SheetDescription>
              {error ? (
                <p role="alert" className="text-body-sm text-money-out-soft-foreground">{error}</p>
              ) : (
                <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden />
              )}
            </div>
          ) : (
            <>
              <header className="flex flex-col gap-4 border-b border-border bg-card px-5 pb-5 pt-6">
                <div className="flex items-center gap-3 pr-8">
                  <CustomerAvatar name={current.name} className="size-14 text-lead" />
                  <div className="min-w-0">
                    <SheetTitle className="truncate text-title-sm font-semibold">{current.name}</SheetTitle>
                    <SheetDescription className="text-body-sm tabular-nums">
                      {ID_TYPE_LABEL[current.id_type]} {current.identification}
                    </SheetDescription>
                  </div>
                </div>

                <ul className="flex flex-col gap-1.5 text-body-sm text-foreground">
                  {current.phone && (
                    <li className="flex items-center gap-2">
                      <Phone className="size-4 text-muted-foreground" aria-hidden />
                      <a href={`tel:${current.phone}`} className="tabular-nums hover:underline">{current.phone}</a>
                    </li>
                  )}
                  {current.email && (
                    <li className="flex items-center gap-2">
                      <Mail className="size-4 text-muted-foreground" aria-hidden />
                      <span className="truncate">{current.email}</span>
                    </li>
                  )}
                  {current.address && (
                    <li className="flex items-center gap-2">
                      <MapPin className="size-4 text-muted-foreground" aria-hidden />
                      <span className="truncate">{current.address}</span>
                    </li>
                  )}
                </ul>

                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-control bg-secondary px-3 py-2.5">
                    <p className="text-caption text-muted-foreground">Visitas</p>
                    <p className="text-title-sm font-semibold tabular-nums">{current.bills.length}</p>
                  </div>
                  <div className="rounded-control bg-money-in-soft px-3 py-2.5">
                    <p className="text-caption text-money-in-soft-foreground">Consumo</p>
                    <p className="text-title-sm font-semibold tabular-nums text-money-in-soft-foreground">{formatPrice(total)}</p>
                  </div>
                </div>

                <Button variant="outline" className="h-11 font-semibold" onClick={() => setEditing(true)}>
                  <Pencil aria-hidden /> Editar datos
                </Button>
              </header>

              <section aria-labelledby="customer-bills" className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-5 py-4">
                <h3 id="customer-bills" className="text-body font-semibold text-foreground">Notas de venta</h3>
                {current.bills.length === 0 ? (
                  <p className="rounded-card border border-dashed border-border px-4 py-6 text-center text-body-sm text-muted-foreground">
                    Todavía no tiene compras a su nombre.
                  </p>
                ) : (
                  <ul className="flex flex-col divide-y divide-border rounded-card border border-border bg-card">
                    {current.bills.map((b) => (
                      <li key={b.id} className="flex items-center gap-3 px-3 py-2.5">
                        <ReceiptText className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                        <div className="min-w-0 flex-1">
                          <p className="text-body-sm font-semibold text-foreground">
                            #{b.bill_number} · {b.place_label}
                          </p>
                          <p className="text-meta text-muted-foreground">
                            {formatShortDate(b.at, timeZone)} · {formatClock(b.at, timeZone)}
                          </p>
                        </div>
                        <span className="text-body-sm font-semibold tabular-nums">{formatPrice(Number(b.total))}</span>
                        <Button asChild variant="ghost" size="icon" className="size-11" aria-label={`Imprimir nota de venta #${b.bill_number}`}>
                          <Link href={`/cash/ticket/${b.id}?print=1`} target="_blank" rel="noopener noreferrer">
                            <Printer className="size-4" aria-hidden />
                          </Link>
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </SheetContent>
      </Sheet>

      <CustomerFormDialog
        restaurantId={restaurantId}
        open={editing}
        onOpenChange={setEditing}
        customer={current}
        onSaved={() => {
          setVersion((v) => v + 1);
          onSaved();
        }}
      />
    </>
  );
}
