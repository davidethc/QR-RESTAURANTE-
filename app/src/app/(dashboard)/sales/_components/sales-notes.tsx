"use client";

import { useMemo, useState } from "react";
import { Banknote, CreditCard, Landmark, ReceiptText, Search, Wallet } from "lucide-react";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/empty-state";
import { posPressable } from "@/components/shared/pos-tone";
import { formatClock, formatShortDate } from "@/lib/customers";
import { PAYMENT_METHOD_LABEL } from "@/lib/payment-method-labels";
import { cn, formatPrice, normalizeText } from "@/lib/utils";
import type { PaymentMethod } from "@/config/constants";
import type { SalesNote } from "@/types/customers";
import type { PrintingSettings } from "@/types/printing";
import { SalesNoteDialog } from "./sales-note-dialog";

const METHOD_ICON: Record<PaymentMethod, typeof Wallet> = {
  CASH: Banknote,
  CARD: CreditCard,
  TRANSFER: Landmark,
  OTHER: Wallet,
};

/**
 * Notas de venta del periodo, la más nueva arriba. Se busca por número,
 * mesa o cliente; tocar una abre su detalle con imprimir y PDF.
 */
export function SalesNotes({
  notes,
  timeZone,
  multiDay,
  settings,
  canSetCustomer,
}: {
  notes: SalesNote[];
  timeZone: string;
  multiDay: boolean;
  settings: PrintingSettings;
  canSetCustomer: boolean;
}) {
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const term = normalizeText(query.trim().replace(/^#/, ""));
    if (!term) return notes;
    return notes.filter(
      (n) =>
        String(n.bill_number) === term ||
        normalizeText(n.place_label).includes(term) ||
        normalizeText(n.customer_name ?? "consumidor final").includes(term) ||
        (n.customer_tax_id ?? "").startsWith(term)
    );
  }, [notes, query]);

  const total = filtered.reduce((s, n) => s + Number(n.total), 0);

  if (notes.length === 0) {
    return (
      <div className="rounded-card border border-dashed border-border bg-card">
        <EmptyState icon={ReceiptText} title="Sin notas de venta en este periodo" description="Cada cuenta cobrada aparece aquí con su detalle." />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por número, mesa o cliente"
            aria-label="Buscar nota de venta"
            className="h-12 rounded-card bg-card pl-12 text-body"
          />
        </div>
        <p className="text-body-sm text-muted-foreground">
          {filtered.length === 1 ? "1 nota" : `${filtered.length} notas`} ·{" "}
          <span className="font-semibold tabular-nums text-foreground">{formatPrice(total)}</span>
        </p>
      </div>

      <ul aria-label="Notas de venta" className="overflow-hidden rounded-card border border-border bg-card shadow-sm">
        <li
          aria-hidden
          className="hidden grid-cols-[6.5rem_4.5rem_minmax(0,1fr)_minmax(0,1.3fr)_6rem_6rem] gap-4 border-b border-border bg-secondary/60 px-4 py-2.5 text-caption font-semibold text-muted-foreground md:grid"
        >
          <span>{multiDay ? "Fecha" : "Hora"}</span>
          <span>Nota</span>
          <span>Lugar</span>
          <span>Cliente</span>
          <span>Pago</span>
          <span className="text-right">Total</span>
        </li>
        {filtered.map((n) => (
          <li key={n.id} className="border-b border-border last:border-b-0">
            <button
              type="button"
              onClick={() => setOpenId(n.id)}
              className={cn(
                posPressable,
                "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 px-4 py-3 text-left hover:bg-muted/60 md:grid-cols-[6.5rem_4.5rem_minmax(0,1fr)_minmax(0,1.3fr)_6rem_6rem]"
              )}
            >
              <span className="hidden text-body-sm tabular-nums text-muted-foreground md:block">
                {multiDay ? `${formatShortDate(n.at, timeZone)} · ` : ""}
                {formatClock(n.at, timeZone)}
              </span>
              <span className="hidden text-body-sm font-semibold tabular-nums text-foreground md:block">#{n.bill_number}</span>
              <span className="min-w-0">
                <span className="block truncate text-body font-semibold text-foreground md:text-body-sm md:font-medium">
                  <span className="md:hidden">#{n.bill_number} · </span>
                  {n.place_label}
                </span>
                <span className="block truncate text-meta text-muted-foreground md:hidden">
                  {formatShortDate(n.at, timeZone)} · {formatClock(n.at, timeZone)} · {n.customer_name ?? "Consumidor final"}
                </span>
              </span>
              <span className="hidden min-w-0 md:block">
                <span className={cn("block truncate text-body-sm", n.customer_name ? "font-medium text-foreground" : "text-muted-foreground")}>
                  {n.customer_name ?? "Consumidor final"}
                </span>
                {n.customer_tax_id && <span className="block truncate text-meta tabular-nums text-muted-foreground">{n.customer_tax_id}</span>}
              </span>
              <span className="hidden items-center gap-1.5 md:flex" aria-label={n.methods.map((m) => PAYMENT_METHOD_LABEL[m]).join(", ")}>
                {n.methods.map((m) => {
                  const Icon = METHOD_ICON[m];
                  return (
                    <span key={m} title={PAYMENT_METHOD_LABEL[m]} className="flex size-8 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                      <Icon className="size-4" aria-hidden />
                    </span>
                  );
                })}
              </span>
              <span className="text-right text-body font-semibold tabular-nums text-foreground">{formatPrice(Number(n.total))}</span>
            </button>
          </li>
        ))}
      </ul>

      <SalesNoteDialog
        billId={openId}
        settings={settings}
        canSetCustomer={canSetCustomer}
        onOpenChange={(open) => !open && setOpenId(null)}
      />
    </div>
  );
}
