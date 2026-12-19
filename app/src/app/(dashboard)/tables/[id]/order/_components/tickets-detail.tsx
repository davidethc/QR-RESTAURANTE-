"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Check, ChevronDown, CircleCheck, Loader2, Pencil, Printer, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { editOrderItem } from "@/lib/actions/orders";
import { completeTicket, returnTicketToPreparation } from "@/lib/actions/kds";
import { useComandaPrinter } from "@/components/print/comanda-printer";
import { toneSoft } from "@/components/shared/pos-tone";
import { ticketNoteLabel } from "@/lib/kds";
import { notify } from "@/lib/notifications";
import { cn, formatPrice } from "@/lib/utils";
import { ProductSheet } from "./product-sheet";
import type { TicketItemView, TicketView } from "@/lib/queries/staff-catalog";
import type { StaffProductDetail } from "@/types/menu";
import type { LinePromo } from "@/lib/actions/promotions";
import { promotionLabel } from "@/lib/promotions";
import { PromoChip, PromoPrice } from "../../../../cash/_components/checkout/promo-line";
import { RemoveDish, SwapDish, type SentDish } from "../../../../cash/_components/new-order/change-dish";

function sentDish(item: TicketItemView, net: number | undefined): SentDish {
  return { id: item.id, name: item.productName, quantity: item.quantity, amount: net ?? item.unitPrice * item.quantity };
}

function hour(iso: string) {
  return new Date(iso).toLocaleTimeString("es-EC", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Detalle de comandas del pedido: cada una es desplegable y cada plato tiene a
 * la vista "Cambiar" (por otro de la carta), "Quitar" y "Nota". También se
 * reimprime (los mismos papeles que desde Cocina).
 * Solo el administrador imprime y marca "Comanda lista", que la quita de la
 * pantalla de cocina (cocina solo mira; el mesero solo envía).
 */
export function TicketsDetail({
  tickets,
  details,
  linePromos,
  place,
  canManage = false,
}: {
  tickets: TicketView[];
  details: Record<string, StaffProductDetail>;
  /** Net subtotal and promo snapshot per line (M13); empty until read. */
  linePromos?: Map<string, LinePromo>;
  /** "Mesa 6 · Lucía". */
  place: string;
  canManage?: boolean;
}) {
  const router = useRouter();
  // Collapsed tickets; every ticket starts open, including ones sent later.
  const [closed, setClosed] = useState<Set<string>>(() => new Set());
  const [changing, setChanging] = useState<{ action: "swap" | "remove"; dish: SentDish } | null>(null);
  const [editing, setEditing] = useState<{ ticket: TicketView; item: TicketItemView } | null>(null);
  const printer = useComandaPrinter();
  const [marking, startMarking] = useTransition();

  function setReady(ticketId: string, ready: boolean) {
    startMarking(async () => {
      if (ready) {
        const r = await completeTicket(ticketId);
        if (!r.ok) return notify.error(r.error);
        notify.success(r.data.delivered ? "Comanda lista: pedido entregado" : "Comanda lista: ya no aparece en cocina");
      } else {
        const r = await returnTicketToPreparation(ticketId);
        if (!r.ok) return notify.error(r.error);
        notify.success("La comanda volvió a cocina");
      }
      router.refresh();
    });
  }

  if (tickets.length === 0) return null;

  return (
    <section aria-label="Comandas del pedido">
      <h2 className="mb-3 text-lead font-semibold text-foreground">
        Comandas enviadas <span className="text-body-sm font-medium tabular-nums text-muted-foreground">· {tickets.length}</span>
      </h2>
      <ul className="space-y-2">
        {tickets.map((ticket) => {
          const isOpen = !closed.has(ticket.id);
          const emptied = ticket.ready && ticket.items.every((i) => i.cancelled);
          return (
            <li key={ticket.id} className="rounded-card border border-border bg-card shadow-sm">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() =>
                  setClosed((prev) => {
                    const next = new Set(prev);
                    if (!next.delete(ticket.id)) next.add(ticket.id);
                    return next;
                  })
                }
                className="flex min-h-12 w-full items-center justify-between gap-2 rounded-card px-4 py-3 text-left transition-colors duration-150 hover:bg-muted/50 motion-reduce:transition-none"
              >
                <span className="text-body font-semibold">
                  {ticket.folio !== null && `Pedido #${ticket.folio} · `}Comanda #{ticket.number} · {hour(ticket.createdAt)} · Por{" "}
                  {ticket.authorName ?? "personal"}
                </span>
                <span
                  className={cn(
                    "ml-auto inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-caption font-semibold",
                    ticket.ready ? toneSoft["money-in"] : toneSoft.attention
                  )}
                >
                  {ticket.ready ? <CircleCheck aria-hidden className="size-3.5" /> : null}
                  {emptied ? "Sin platos" : ticket.ready ? "Lista" : "En cocina"}
                </span>
                <ChevronDown className={cn("size-4 shrink-0 transition-transform", isOpen && "rotate-180")} />
              </button>

              {isOpen && (
                <div className="border-t border-border px-4 py-3">
                  {ticket.notes && (
                    <p className={cn("mb-3 rounded-control border px-3 py-2 text-body-sm font-semibold", toneSoft.attention)}>
                      {ticketNoteLabel(ticket.notes)}: {ticket.notes}
                    </p>
                  )}
                  <ul className="divide-y divide-border">
                    {ticket.items.map((item) => {
                      const promo = linePromos?.get(item.id);
                      const hasPromo = !!promo && promo.promo_discount > 0 && !item.cancelled;
                      return (
                      <li key={item.id} className="flex flex-wrap items-start gap-x-2 gap-y-1.5 py-2.5 first:pt-0">
                        <span className={cn("min-w-0 flex-1", item.cancelled && "line-through opacity-60")}>
                          <span className="block text-body-sm font-medium">
                            {item.quantity} × {item.productName}
                          </span>
                          {item.options.length > 0 && (
                            <span className="block text-meta text-muted-foreground">
                              {item.options.join(", ")}
                            </span>
                          )}
                          {item.notes && (
                            <span className="block text-meta text-muted-foreground">{item.notes}</span>
                          )}
                          {hasPromo && (promo.promotions?.length ?? 0) > 0 && (
                            <span className="mt-1 flex flex-wrap gap-1">
                              {promo.promotions!.map((r) => (
                                <PromoChip key={r.id || r.type} label={promotionLabel(r)} />
                              ))}
                            </span>
                          )}
                        </span>
                        {hasPromo ? (
                          <PromoPrice list={item.unitPrice * item.quantity} net={promo.subtotal} className="flex-col items-end gap-0 text-body-sm" />
                        ) : (
                          <span className="tabular-nums text-body-sm text-wine">
                            {formatPrice(promo?.subtotal ?? item.unitPrice * item.quantity)}
                          </span>
                        )}
                        {!item.cancelled && (
                          <span className="flex w-full flex-wrap gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              className="h-11 flex-1 rounded-control px-3 text-body-sm font-semibold sm:flex-none"
                              aria-label={`Cambiar ${item.productName} por otro plato`}
                              onClick={() => setChanging({ action: "swap", dish: sentDish(item, promo?.subtotal) })}
                            >
                              <ArrowLeftRight className="size-4" aria-hidden /> Cambiar
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              className="h-11 flex-1 rounded-control border-money-out-border px-3 text-body-sm font-semibold text-money-out-soft-foreground sm:flex-none"
                              aria-label={`Quitar ${item.productName}`}
                              onClick={() => setChanging({ action: "remove", dish: sentDish(item, promo?.subtotal) })}
                            >
                              <Trash2 className="size-4" aria-hidden /> Quitar
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              className="h-11 rounded-control px-3 text-body-sm font-semibold text-muted-foreground"
                              aria-label={`Nota de ${item.productName}`}
                              disabled={!item.productId}
                              onClick={() => setEditing({ ticket, item })}
                            >
                              <Pencil className="size-4" aria-hidden /> Nota
                            </Button>
                          </span>
                        )}
                      </li>
                      );
                    })}
                  </ul>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {canManage && !emptied && (ticket.ready ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11 rounded-control"
                        disabled={marking}
                        onClick={() => setReady(ticket.id, false)}
                      >
                        <RotateCcw className="size-4" /> Volver a cocina
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        className="min-h-11 rounded-control bg-money-in text-money-in-foreground hover:bg-money-in/90"
                        disabled={marking}
                        onClick={() => setReady(ticket.id, true)}
                      >
                        {marking ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Comanda lista
                      </Button>
                    ))}
                    {canManage && printer && (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11 rounded-control"
                        onClick={() => void printer.printById(ticket.id)}
                      >
                        <Printer className="size-4" /> {printer.printed.has(ticket.id) ? "Reimprimir comanda" : "Imprimir comanda"}
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {changing?.action === "swap" && (
        <SwapDish
          dish={changing.dish}
          place={place}
          channel="pos.tables"
          onClose={() => setChanging(null)}
          onDone={() => router.refresh()}
        />
      )}
      {changing?.action === "remove" && (
        <RemoveDish dish={changing.dish} onClose={() => setChanging(null)} onDone={() => router.refresh()} />
      )}

      {editing && editing.item.productId && (
        <ProductSheet
          key={editing.item.id}
          product={{
            id: editing.item.productId,
            name: editing.item.productName,
            price: editing.item.unitPrice,
          }}
          detail={details[editing.item.productId]}
          initial={{
            id: editing.item.id,
            productId: editing.item.productId,
            name: editing.item.productName,
            price: editing.item.unitPrice,
            quantity: editing.item.quantity,
            notes: editing.item.notes ?? "",
            variantId: editing.item.variantId ?? undefined,
          }}
          sentLine
          onClose={() => setEditing(null)}
          onConfirm={async (line) => {
            const { item } = editing;
            const changes: { variantId?: string; notes?: string } = {};
            if (line.variantId && line.variantId !== item.variantId) changes.variantId = line.variantId;
            if (line.notes !== (item.notes ?? "")) changes.notes = line.notes;
            if (changes.variantId === undefined && changes.notes === undefined) {
              setEditing(null);
              return notify.error("No hay cambios que guardar");
            }
            const result = await editOrderItem(item.id, changes);
            if (!result.ok) return notify.error(result.error);
            setEditing(null);
            notify.success("Producto actualizado");
            router.refresh();
          }}
        />
      )}
    </section>
  );
}
