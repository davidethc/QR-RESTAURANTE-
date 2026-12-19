"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { formatClock, formatShortDate } from "@/lib/customers";
import { methodsText } from "@/lib/panel";
import { formatPrice } from "@/lib/utils";
import type { SalesNote } from "@/types/customers";
import type { PrintingSettings } from "@/types/printing";
import { SalesNoteDialog } from "../../sales/_components/sales-note-dialog";

/** Las últimas cuentas cobradas; tocar una abre su detalle. */
export function LatestSales({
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
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <>
      <ul className="flex flex-col divide-y divide-border">
        {notes.map((n) => (
          <li key={n.id}>
            <button
              type="button"
              onClick={() => setOpenId(n.id)}
              className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-control px-2 py-3 text-left transition-colors duration-150 hover:bg-muted/70 focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-body text-foreground">
                  {formatShortDate(n.at, timeZone)}, {formatClock(n.at, timeZone)} · {n.place_label}
                </span>
                <span className="truncate text-body-sm text-muted-foreground">{methodsText(n.methods)}</span>
              </span>
              <strong className="shrink-0 text-body font-bold tabular-nums text-foreground">{formatPrice(Number(n.total))}</strong>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <SalesNoteDialog billId={openId} settings={settings} canSetCustomer={canSetCustomer} onOpenChange={(open) => !open && setOpenId(null)} />
    </>
  );
}
