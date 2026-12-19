"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ChevronRight, Clock3, Pencil, Phone, Plus, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { toneText } from "@/components/shared/pos-tone";
import { StatusMetric, StatusPill, StatusStrip } from "@/components/shared/status-strip";
import { archiveSupplier } from "@/lib/actions/inventory";
import { formatDay } from "@/lib/inventory";
import { cn, formatPrice } from "@/lib/utils";
import type { Supplier, SupplierSummary } from "@/types/inventory";
import { InventoryTabs } from "./inventory-tabs";
import { SupplierFormDialog } from "./supplier-form-dialog";

/** Proveedores: a quién se le compra, cuánto y cuánto se le debe. */
export function SuppliersWorkspace({ restaurantId, suppliers }: { restaurantId: string; suppliers: SupplierSummary[] }) {
  const router = useRouter();
  const [form, setForm] = useState<{ supplier: Supplier | null } | null>(null);
  const owed = suppliers.reduce((s, x) => s + x.owed, 0);

  return (
    <main data-caja className="min-h-full bg-background">
      <h1 className="sr-only">Proveedores</h1>
      <StatusStrip
        status={<StatusPill tone="info" icon={Truck} title="Proveedores" detail={suppliers.length === 1 ? "1 registrado" : `${suppliers.length} registrados`} />}
        metrics={<StatusMetric label="Les debes" value={formatPrice(owed)} tone={owed > 0 ? "attention" : "neutral"} icon={Clock3} />}
        actions={
          <Button className="h-12 px-5 text-body font-semibold" onClick={() => setForm({ supplier: null })}>
            <Plus aria-hidden /> Agregar proveedor
          </Button>
        }
      />
      <div className="flex flex-col gap-4 px-4 pb-12 pt-4 md:px-6">
        <InventoryTabs active="proveedores" />
        {suppliers.length === 0 ? (
          <div className="rounded-card border border-dashed border-border bg-card">
            <EmptyState
              icon={Truck}
              title="Todavía no hay proveedores"
              description="Agrega a quien te entrega la carne, las bebidas o el marisco. Así sabes cuánto le compras y cuánto le debes."
              action={
                <Button className="h-12 px-5 font-semibold" onClick={() => setForm({ supplier: null })}>
                  <Plus aria-hidden /> Agregar el primero
                </Button>
              }
            />
          </div>
        ) : (
          <ul aria-label="Proveedores" className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {suppliers.map((s) => (
              <li key={s.id} className="flex flex-col rounded-card border border-border bg-card shadow-sm">
                <button type="button" onClick={() => setForm({ supplier: s })} className="flex items-center gap-3 rounded-t-card px-4 pt-4 pb-3 text-left hover:bg-muted/60">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-control border border-border bg-secondary">
                    <Truck className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-semibold text-foreground">{s.name}</span>
                    <span className="block truncate text-meta text-muted-foreground">{s.notes ?? (s.tax_id ? `RUC ${s.tax_id}` : s.last_on ? `Última compra: ${formatDay(s.last_on)}` : "Sin compras todavía")}</span>
                  </span>
                  <Pencil className="size-4 shrink-0 text-muted-foreground" aria-label="Editar" />
                </button>
                <dl className="grid grid-cols-2 gap-px border-y border-border bg-border text-body-sm">
                  <div className="bg-card px-4 py-2.5">
                    <dt className="text-caption text-muted-foreground">Le has comprado</dt>
                    <dd className="font-semibold tabular-nums text-foreground">{formatPrice(s.total)}</dd>
                  </div>
                  <div className="bg-card px-4 py-2.5">
                    <dt className="text-caption text-muted-foreground">Le debes</dt>
                    <dd className={cn("font-semibold tabular-nums", s.owed > 0 ? toneText.attention : "text-foreground")}>{formatPrice(s.owed)}</dd>
                  </div>
                </dl>
                <div className="flex items-center justify-between gap-2 px-2 py-1.5">
                  {s.phone ? (
                    <a href={`tel:${s.phone.replace(/[^\d+]/g, "")}`} className="flex min-h-11 items-center gap-2 rounded-button px-2 text-body-sm font-semibold tabular-nums text-foreground hover:bg-muted">
                      <Phone className="size-4 text-muted-foreground" aria-hidden /> {s.phone}
                    </a>
                  ) : (
                    <button type="button" onClick={() => setForm({ supplier: s })} className="flex min-h-11 items-center gap-1 rounded-button px-2 text-body-sm text-muted-foreground hover:bg-muted">
                      Agregar teléfono <ChevronRight className="size-4" aria-hidden />
                    </button>
                  )}
                  <ConfirmDialog
                    trigger={
                      <Button variant="ghost" size="icon" className="size-11 text-muted-foreground" aria-label={`Quitar ${s.name}`}>
                        <Archive aria-hidden />
                      </Button>
                    }
                    title={`¿Quitar a «${s.name}»?`}
                    description="Ya no sale al registrar compras. Las que le hiciste se conservan."
                    confirmLabel="Quitar"
                    destructive
                    action={() => archiveSupplier(s.id)}
                    successMessage="Proveedor quitado"
                    onSuccess={() => router.refresh()}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <SupplierFormDialog
        restaurantId={restaurantId}
        open={form !== null}
        onOpenChange={(o) => !o && setForm(null)}
        supplier={form?.supplier ?? null}
        onSaved={() => router.refresh()}
      />
    </main>
  );
}
