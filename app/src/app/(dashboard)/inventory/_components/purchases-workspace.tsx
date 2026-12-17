"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, Ban, Clock3, Coins, Loader2, Receipt, ShoppingBasket, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/shared/empty-state";
import { posPressable, toneSoft, type PosTone } from "@/components/shared/pos-tone";
import { SegmentedControl } from "@/components/shared/segmented-control";
import { StatusMetric, StatusPill, StatusStrip } from "@/components/shared/status-strip";
import { payPurchase, voidPurchase } from "@/lib/actions/inventory";
import { formatDay, formatQuantity, formatUnitCost, unitOne } from "@/lib/inventory";
import { notify } from "@/lib/notifications";
import { cn, formatPrice } from "@/lib/utils";
import type { Purchase } from "@/types/inventory";
import { InventoryTabs } from "./inventory-tabs";
import { PurchaseWizard } from "./purchase-wizard";

function paymentStatus(p: Purchase): { label: string; tone: PosTone } {
  if (p.status === "VOID") return { label: "Anulada", tone: "neutral" };
  if (!p.paid_at) return { label: "Por pagar", tone: "attention" };
  return { label: p.paid_with === "cash" ? "Pagada de la caja" : "Pagada", tone: "money-in" };
}

/** Compras: las últimas, lo que se debe y el botón para registrar una. */
export function PurchasesWorkspace({
  restaurantId,
  purchases,
  monthPrefix,
}: {
  restaurantId: string;
  purchases: Purchase[];
  /** "2026-12": para la cifra del mes. */
  monthPrefix: string;
}) {
  const router = useRouter();
  const [buying, setBuying] = useState(false);
  const [filter, setFilter] = useState<"all" | "owed">("all");
  const [openId, setOpenId] = useState<string | null>(null);

  const owed = purchases.filter((p) => p.status === "POSTED" && !p.paid_at);
  const month = purchases.filter((p) => p.status === "POSTED" && p.purchased_on.startsWith(monthPrefix));
  const shown = filter === "owed" ? owed : purchases;
  const open = purchases.find((p) => p.id === openId) ?? null;
  const sum = (rows: Purchase[]) => rows.reduce((s, p) => s + p.total, 0);

  return (
    <main data-caja className="min-h-full bg-background">
      <h1 className="sr-only">Compras</h1>
      <StatusStrip
        status={<StatusPill tone="info" icon={ShoppingBasket} title="Compras" detail="Lo que entra al inventario" />}
        metrics={
          <>
            <StatusMetric label="Comprado este mes" value={formatPrice(sum(month))} icon={Coins} />
            <StatusMetric label="Por pagar" value={formatPrice(sum(owed))} tone={owed.length > 0 ? "attention" : "neutral"} icon={Clock3} />
          </>
        }
        actions={
          <Button className="h-12 px-5 text-body font-semibold" onClick={() => setBuying(true)}>
            <ShoppingBasket aria-hidden /> Registrar compra
          </Button>
        }
      />
      <div className="flex flex-col gap-4 px-4 pb-12 pt-4 md:px-6">
        <InventoryTabs active="compras" />
        {purchases.length > 0 && (
          <div className="self-start">
            <SegmentedControl
              aria-label="Filtrar compras"
              value={filter}
              onValueChange={setFilter}
              options={[
                { value: "all", label: "Todas" },
                { value: "owed", label: `Por pagar (${owed.length})` },
              ]}
            />
          </div>
        )}

        {shown.length === 0 ? (
          <div className="rounded-card border border-dashed border-border bg-card">
            <EmptyState
              icon={filter === "owed" ? Receipt : ShoppingBasket}
              title={filter === "owed" ? "No debes nada" : "Todavía no hay compras"}
              description={filter === "owed" ? "Todas las compras están pagadas." : "Registra lo que te llega: sube el stock y sabes cuánto te cuesta cada plato."}
              action={
                filter === "owed" ? undefined : (
                  <Button className="h-12 px-5 font-semibold" onClick={() => setBuying(true)}>
                    <ShoppingBasket aria-hidden /> Registrar la primera
                  </Button>
                )
              }
            />
          </div>
        ) : (
          <ul aria-label="Compras" className="overflow-hidden rounded-card border border-border bg-card shadow-sm">
            {shown.map((p) => {
              const status = paymentStatus(p);
              return (
                <li key={p.id} className="border-b border-border last:border-b-0">
                  <button
                    type="button"
                    onClick={() => setOpenId(p.id)}
                    className={cn(posPressable, "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-3 text-left hover:bg-muted/60 active:scale-100 md:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)_10rem_6rem]", p.status === "VOID" && "opacity-60")}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-body font-semibold text-foreground">{p.supplier_name ?? "Mercado o tienda"}</span>
                      <span className="block text-meta tabular-nums text-muted-foreground">
                        Compra {p.number} · {formatDay(p.purchased_on)}
                      </span>
                    </span>
                    <span className="hidden truncate text-body-sm text-muted-foreground md:block">{p.items.map((i) => i.name).join(", ")}</span>
                    <span className="hidden justify-self-start md:block">
                      <StatusChip {...status} />
                    </span>
                    <span className="flex flex-col items-end gap-1">
                      <span className={cn("text-body font-semibold tabular-nums text-foreground", p.status === "VOID" && "line-through")}>{formatPrice(p.total)}</span>
                      <span className="md:hidden">
                        <StatusChip {...status} />
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <PurchaseWizard restaurantId={restaurantId} open={buying} onOpenChange={setBuying} />
      <PurchaseSheet purchase={open} onOpenChange={(o) => !o && setOpenId(null)} onChanged={() => router.refresh()} />
    </main>
  );
}

function StatusChip({ label, tone }: { label: string; tone: PosTone }) {
  return <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-caption font-semibold", toneSoft[tone])}>{label}</span>;
}

function PurchaseSheet({
  purchase: p,
  onOpenChange,
  onChanged,
}: {
  purchase: Purchase | null;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
}) {
  return (
    <Sheet open={p !== null} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
        {p && (
          <>
            <header className="flex flex-col gap-2 border-b border-border bg-card px-5 pb-4 pt-6">
              <SheetTitle className="pr-8 text-title-sm font-semibold">{p.supplier_name ?? "Mercado o tienda"}</SheetTitle>
              <SheetDescription className="text-body-sm tabular-nums">
                Compra {p.number} · {formatDay(p.purchased_on)}
                {p.invoice_number && ` · Factura ${p.invoice_number}`}
                {p.created_by_name && ` · ${p.created_by_name}`}
              </SheetDescription>
              <p className="flex items-center gap-3">
                <span className={cn("text-title-lg font-semibold tabular-nums", p.status === "VOID" && "line-through opacity-60")}>{formatPrice(p.total)}</span>
                <StatusChip {...paymentStatus(p)} />
              </p>
              {p.void_reason && <p className="text-body-sm text-muted-foreground">Motivo: {p.void_reason}</p>}
            </header>
            <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto px-5">
              {p.items.map((i) => (
                <li key={i.ingredient_id} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body font-medium text-foreground">{i.name}</p>
                    <p className="text-meta tabular-nums text-muted-foreground">
                      {formatQuantity(i.quantity, i.unit)} a {formatUnitCost(i.unit_cost)} cada {unitOne(i.unit)}
                    </p>
                  </div>
                  <p className="text-body font-semibold tabular-nums text-foreground">{formatPrice(i.total_cost)}</p>
                </li>
              ))}
            </ul>
            {p.status === "POSTED" && <PurchaseActions key={p.id} purchase={p} onChanged={onChanged} />}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function PurchaseActions({ purchase: p, onChanged }: { purchase: Purchase; onChanged: () => void }) {
  const [pending, setPending] = useState<"cash" | "transfer" | "void" | null>(null);
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function pay(paidWith: "cash" | "transfer") {
    setPending(paidWith);
    setError(null);
    const r = await payPurchase(p.id, paidWith);
    setPending(null);
    if (!r.ok) return setError(r.error);
    notify.success(`Compra ${p.number} pagada`);
    onChanged();
  }
  async function confirmVoid() {
    setPending("void");
    setError(null);
    const r = await voidPurchase(p.id, reason);
    setPending(null);
    if (!r.ok) return setError(r.error);
    notify.success(`Compra ${p.number} anulada`);
    setVoiding(false);
    onChanged();
  }

  return (
    <div className="flex flex-col gap-3 border-t border-border bg-card px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      {error && <p role="alert" className={cn("rounded-control border px-3 py-2 text-body-sm", toneSoft["money-out"])}>{error}</p>}
      {!p.paid_at && !voiding && (
        <div>
          <p className="mb-2 text-body-sm font-semibold text-foreground">¿Ya la pagaste?</p>
          <div className="grid grid-cols-2 gap-2">
            <Button className="h-12 font-semibold" disabled={pending !== null} onClick={() => void pay("cash")}>
              {pending === "cash" ? <Loader2 className="animate-spin" aria-hidden /> : <Wallet aria-hidden />} Con la caja
            </Button>
            <Button variant="outline" className="h-12 font-semibold" disabled={pending !== null} onClick={() => void pay("transfer")}>
              {pending === "transfer" ? <Loader2 className="animate-spin" aria-hidden /> : <ArrowRightLeft aria-hidden />} Transferencia
            </Button>
          </div>
        </div>
      )}
      {voiding ? (
        <div className="flex flex-col gap-3">
          <div>
            <Label htmlFor="void-reason" className="mb-1.5 block text-body-sm font-semibold">¿Por qué la anulas?</Label>
            <Textarea id="void-reason" autoFocus rows={2} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej: la registré dos veces" />
            <p className="mt-1.5 text-meta text-muted-foreground">
              Se resta del stock lo que entró{p.paid_with === "cash" && ` y los ${formatPrice(p.total)} vuelven a la caja abierta`}.
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" className="h-12 px-5" disabled={pending !== null} onClick={() => setVoiding(false)}>No anular</Button>
            <Button variant="destructive" className="h-12 flex-1 font-semibold" disabled={pending !== null || reason.trim().length < 3} onClick={() => void confirmVoid()}>
              {pending === "void" && <Loader2 className="animate-spin" aria-hidden />} Anular compra
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="ghost" className="h-11 text-muted-foreground" onClick={() => setVoiding(true)}>
          <Ban aria-hidden /> Anular esta compra
        </Button>
      )}
    </div>
  );
}
