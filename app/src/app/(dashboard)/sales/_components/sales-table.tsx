"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Eye, Funnel, ReceiptText, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/shared/empty-state";
import { formatClock, formatShortDate } from "@/lib/customers";
import { methodsText, plural } from "@/lib/panel";
import { PAYMENT_METHOD_LABEL } from "@/lib/payment-method-labels";
import { cn, formatPrice, normalizeText } from "@/lib/utils";
import type { PaymentMethod } from "@/config/constants";
import type { SalesNote } from "@/types/customers";
import type { PrintingSettings } from "@/types/printing";
import { SalesNoteDialog } from "./sales-note-dialog";

const PAGE_SIZE = 12;
const METHODS = Object.keys(PAYMENT_METHOD_LABEL) as PaymentMethod[];

/**
 * Todas las ventas del periodo, la más nueva arriba. Se busca por número,
 * mesa o cliente y se filtra por forma de pago; tocar una fila abre su
 * detalle con lo que pidió, cómo pagó, imprimir y PDF.
 */
export function SalesTable({
  notes,
  timeZone,
  settings,
  canSetCustomer,
}: {
  notes: SalesNote[];
  timeZone: string;
  settings: PrintingSettings;
  canSetCustomer: boolean;
}) {
  const [query, setQuery] = useState("");
  const [method, setMethod] = useState<PaymentMethod | "all">("all");
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const term = normalizeText(query.trim().replace(/^#/, ""));
    return notes.filter(
      (n) =>
        (method === "all" || n.methods.includes(method)) &&
        (!term ||
          String(n.bill_number) === term ||
          normalizeText(n.place_label).includes(term) ||
          normalizeText(n.customer_name ?? "consumidor final").includes(term) ||
          (n.customer_tax_id ?? "").startsWith(term))
    );
  }, [notes, query, method]);

  const total = filtered.reduce((sum, n) => sum + Number(n.total), 0);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const shown = filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  if (notes.length === 0) {
    return (
      <section aria-label="Lista de ventas" className="rounded-[1.25rem] border border-dashed border-border bg-card">
        <EmptyState icon={ReceiptText} title="No hay ventas en este periodo" description="Cada cuenta que cobres aparece aquí con su detalle." />
      </section>
    );
  }

  return (
    <section aria-label="Lista de ventas" className="overflow-hidden rounded-[1.25rem] border border-border bg-card">
      <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
        <div className="relative min-w-60 flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
            placeholder="Buscar número, mesa o cliente"
            aria-label="Buscar venta"
            className="h-11 pl-10 text-body-sm"
          />
        </div>
        <Select
          value={method}
          onValueChange={(v) => {
            setMethod(v as PaymentMethod | "all");
            setPage(0);
          }}
        >
          <SelectTrigger aria-label="Forma de pago" className="h-11 rounded-button px-3 text-body-sm font-semibold data-[size=default]:h-11">
            <span className="flex items-center gap-2">
              <Funnel className="size-4 text-muted-foreground" aria-hidden />
              <SelectValue />
            </span>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all" className="min-h-11">
              Pago: todos
            </SelectItem>
            {METHODS.map((m) => (
              <SelectItem key={m} value={m} className="min-h-11">
                {PAYMENT_METHOD_LABEL[m]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="ml-auto text-body-sm text-muted-foreground" aria-live="polite">
          {plural(filtered.length, "venta", "ventas")} · <strong className="font-semibold tabular-nums text-foreground">{formatPrice(total)}</strong>
        </p>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={Search} title="No encontramos esa venta" description="Prueba con otro número o nombre, o cambia el periodo arriba." />
      ) : (
        <>
          <table className="hidden w-full text-body-sm md:table">
            <thead>
              <tr className="border-b border-border bg-secondary/50 text-left text-meta text-muted-foreground">
                <th scope="col" className="py-3 pr-2 pl-5 font-semibold">Nota</th>
                <th scope="col" className="px-2 py-3 font-semibold">Fecha</th>
                <th scope="col" className="px-2 py-3 font-semibold">Mesa o pedido</th>
                <th scope="col" className="px-2 py-3 font-semibold">Cliente</th>
                <th scope="col" className="px-2 py-3 text-right font-semibold">Total</th>
                <th scope="col" className="py-3 pr-2 pl-5 font-semibold">Pago</th>
                <th scope="col" className="py-3 pr-5 pl-2 text-right font-semibold">
                  <span className="sr-only">Acción</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {shown.map((n) => (
                <tr key={n.id} onClick={() => setOpenId(n.id)} className="cursor-pointer transition-colors duration-150 hover:bg-muted/60">
                  <td className="py-3 pr-2 pl-5 font-semibold tabular-nums text-foreground">#{n.bill_number}</td>
                  <td className="px-2 py-3 whitespace-nowrap">
                    <span className="block text-foreground">{formatShortDate(n.at, timeZone)}</span>
                    <span className="block text-meta tabular-nums text-muted-foreground">{formatClock(n.at, timeZone)}</span>
                  </td>
                  <td className="max-w-48 truncate px-2 py-3 text-foreground">{n.place_label}</td>
                  <td className="max-w-56 px-2 py-3">
                    <span className={cn("block truncate", n.customer_name ? "font-medium text-foreground" : "text-muted-foreground")}>
                      {n.customer_name ?? "Consumidor final"}
                    </span>
                    {n.customer_tax_id && <span className="block truncate text-meta tabular-nums text-muted-foreground">{n.customer_tax_id}</span>}
                  </td>
                  <td className="px-2 py-3 text-right text-body font-bold tabular-nums text-foreground">{formatPrice(Number(n.total))}</td>
                  <td className="py-3 pr-2 pl-5">
                    <PaidBadge methods={n.methods} />
                  </td>
                  <td className="py-2 pr-5 pl-2 text-right">
                    <Button
                      type="button"
                      variant="outline"
                      className="h-10 px-3 font-semibold"
                      aria-label={`Ver la venta #${n.bill_number}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenId(n.id);
                      }}
                    >
                      <Eye aria-hidden /> Ver
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <ul className="divide-y divide-border md:hidden">
            {shown.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(n.id)}
                  className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-muted focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none focus-visible:ring-inset"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-body font-semibold text-foreground">
                      #{n.bill_number} · {n.place_label}
                    </span>
                    <span className="truncate text-meta text-muted-foreground">
                      {formatShortDate(n.at, timeZone)}, {formatClock(n.at, timeZone)} · {n.customer_name ?? "Consumidor final"}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <strong className="text-body font-bold tabular-nums text-foreground">{formatPrice(Number(n.total))}</strong>
                    <PaidBadge methods={n.methods} />
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {pages > 1 && (
        <nav aria-label="Páginas de ventas" className="flex items-center justify-between gap-3 border-t border-border px-4 py-3">
          <p className="text-body-sm tabular-nums text-muted-foreground">
            {current * PAGE_SIZE + 1}–{Math.min(filtered.length, (current + 1) * PAGE_SIZE)} de {filtered.length}
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="h-11 px-3" disabled={current === 0} onClick={() => setPage(current - 1)}>
              <ChevronLeft aria-hidden /> Anterior
            </Button>
            <Button type="button" variant="outline" className="h-11 px-3" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
              Siguiente <ChevronRight aria-hidden />
            </Button>
          </div>
        </nav>
      )}

      <SalesNoteDialog billId={openId} settings={settings} canSetCustomer={canSetCustomer} onOpenChange={(open) => !open && setOpenId(null)} />
    </section>
  );
}

function PaidBadge({ methods }: { methods: PaymentMethod[] }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-money-in-soft px-2.5 py-1 text-caption font-semibold whitespace-nowrap text-money-in-soft-foreground">
      <span aria-hidden className="size-1.5 rounded-full bg-money-in" />
      {methodsText(methods)}
    </span>
  );
}
