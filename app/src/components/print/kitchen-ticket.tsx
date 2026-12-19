import { formatTicketTime, groupKitchenOptions, kitchenFontPx, textLines } from "@/lib/printing";
import { serviceLabel, ticketNoteLabel, type ComandaMoney, type KitchenTicket } from "@/lib/kds";
import { formatPrice } from "@/lib/utils";
import type { ComandaCopy } from "@/lib/printed-comandas";
import type { PrintFontSize } from "@/types/printing";

const COPY_LABEL: Record<ComandaCopy, string> = { kitchen: "Cocina", cash: "Copia caja" };

/** Kitchen comanda, black on white, large type: read at arm's length. */
export function KitchenPrintTicket({
  ticket,
  fontSize,
  timeZone,
  copy = null,
  money = null,
  framed = true,
}: {
  ticket: KitchenTicket;
  fontSize: PrintFontSize;
  timeZone: string;
  /** Quién se queda con este papel; sin valor, la comanda sale sin rótulo. */
  copy?: ComandaCopy | null;
  /** Precio de cada plato y total; null = no se pudo leer y sale sin precios. */
  money?: ComandaMoney | null;
  framed?: boolean;
}) {
  const order = ticket.folio ?? ticket.short_code;
  const author = ticket.author_name ?? (ticket.source === "digital_menu" ? "Menú digital" : "Personal");

  return (
    <div
      data-print-root
      style={{ fontSize: kitchenFontPx(fontSize) }}
      className={
        "flex flex-col gap-[0.6em] bg-white font-mono leading-tight text-black print:mx-auto print:w-[72mm] print:rounded-none print:border-0 print:p-0 print:shadow-none " +
        (framed ? "rounded-2xl border border-border/60 p-4 shadow-card" : "")
      }
    >
      <div className="flex flex-col gap-[0.15em] text-center">
        {copy && (
          <p className="mx-auto mb-[0.35em] border-2 border-black px-[0.8em] py-[0.1em] text-[0.85em] font-bold uppercase tracking-wider">
            {COPY_LABEL[copy]}
          </p>
        )}
        <p className="text-[1.5em] font-bold uppercase">{serviceLabel(ticket)}</p>
        {ticket.customer_name && <p className="font-bold">{ticket.customer_name}</p>}
        <p className="text-[0.8em]">
          {order != null ? `Pedido #${order} · ` : ""}Comanda {ticket.number}
        </p>
        <p className="text-[0.8em]">
          Entró {formatTicketTime(ticket.created_at, timeZone)} · Tomó: {author}
        </p>
      </div>

      {ticket.order_notes && (
        <div className="border-2 border-black px-[0.5em] py-[0.3em] text-center">
          <p className="text-[0.7em] font-bold uppercase">{ticketNoteLabel(ticket.order_notes)}</p>
          {textLines(ticket.order_notes).map((line, i) => (
            <p key={i} className="text-[1.1em] font-bold uppercase">
              {line}
            </p>
          ))}
        </div>
      )}

      {ticket.lines.length > 0 && <Dashed />}

      <ul className="flex flex-col gap-[0.7em] empty:hidden">
        {ticket.lines.map((l) => (
          <li key={l.id} className="flex flex-col">
            <p className="flex items-baseline justify-between gap-[0.5em] font-bold">
              <span className="min-w-0">
                {l.quantity} x {l.product_name}
                {l.variant_name ? ` · ${l.variant_name}` : ""}
              </span>
              {money?.lines[l.id] !== undefined && <span className="shrink-0 tabular-nums">{formatPrice(money.lines[l.id])}</span>}
            </p>
            {groupKitchenOptions(l.options).map((g, i) => (
              <p key={i} className="pl-[1em] text-[0.85em]">
                {g.group ? `${g.group.toUpperCase()}: ` : "+ "}
                {g.values.join(" · ")}
              </p>
            ))}
            {l.notes && <p className="pl-[1em] font-bold">** {l.notes} **</p>}
          </li>
        ))}
      </ul>

      {money && ticket.lines.length > 0 && (
        <>
          <Dashed />
          {money.shipping > 0 && (
            <p className="flex items-baseline justify-between gap-[0.5em]">
              <span>Envío</span>
              <span className="tabular-nums">{formatPrice(money.shipping)}</span>
            </p>
          )}
          <p className="flex items-baseline justify-between gap-[0.5em] text-[1.15em] font-bold">
            <span>{ticket.number > 1 ? `Total comanda ${ticket.number}` : "TOTAL"}</span>
            <span className="tabular-nums">{formatPrice(money.total)}</span>
          </p>
        </>
      )}

      <Dashed />
    </div>
  );
}

function Dashed() {
  return <div className="border-t-2 border-dashed border-black/40 print:border-black" aria-hidden />;
}
