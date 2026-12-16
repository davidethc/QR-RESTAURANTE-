"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Coins, Repeat, Search, UserPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/empty-state";
import { posPressable } from "@/components/shared/pos-tone";
import { StatusMetric, StatusPill, StatusStrip } from "@/components/shared/status-strip";
import { CustomerAvatar } from "@/components/customers/customer-avatar";
import { CustomerFormDialog } from "@/components/customers/customer-form-dialog";
import { formatShortDate } from "@/lib/customers";
import { cleanIdentification, ID_TYPE_LABEL } from "@/lib/ecuador-id";
import { cn, formatPrice, normalizeText } from "@/lib/utils";
import type { Customer, CustomerSummary } from "@/types/customers";
import { CustomerDetailSheet } from "./customer-detail-sheet";

/**
 * Clientes: buscar, agregar y ver qué consumió cada uno. Misma identidad
 * que Caja: franja de cifras arriba, la búsqueda y el botón principal a
 * mano, y la lista. Tocar un cliente abre su ficha con sus notas de venta.
 */
export function CustomersWorkspace({
  restaurantId,
  timeZone,
  customers,
}: {
  restaurantId: string;
  timeZone: string;
  customers: CustomerSummary[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const term = normalizeText(query.trim());
    if (!term) return customers;
    const digits = cleanIdentification(query);
    return customers.filter(
      (c) => normalizeText(c.name).includes(term) || (digits !== "" && c.identification.startsWith(digits))
    );
  }, [customers, query]);

  const draft = useMemo(() => {
    const term = query.trim();
    if (!term) return undefined;
    return /^[\d\s.-]+$/.test(term) ? { identification: cleanIdentification(term) } : { name: term };
  }, [query]);

  const returning = customers.filter((c) => c.visits >= 2).length;
  const spent = customers.reduce((s, c) => s + Number(c.total_spent), 0);

  function saved(c: Customer) {
    router.refresh();
    setOpenId(c.id);
  }

  return (
    <main data-caja className="min-h-full bg-background">
      <h1 className="sr-only">Clientes</h1>
      <StatusStrip
        status={
          <StatusPill
            tone={customers.length > 0 ? "info" : "neutral"}
            icon={Users}
            title="Clientes"
            detail={customers.length === 1 ? "1 registrado" : `${customers.length} registrados`}
          />
        }
        metrics={
          <>
            <StatusMetric label="Volvieron" value={String(returning)} tone="money-in" icon={Repeat} />
            <StatusMetric label="Consumo total" value={formatPrice(spent)} icon={Coins} />
          </>
        }
        actions={
          <Button className="h-12 px-5 text-body font-semibold" onClick={() => setCreating(true)}>
            <UserPlus aria-hidden /> Agregar cliente
          </Button>
        }
      />

      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 pb-12 pt-4 md:px-6">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre, cédula o RUC"
            aria-label="Buscar cliente"
            className="h-12 rounded-card bg-card pl-12 text-body"
          />
        </div>

        {customers.length === 0 ? (
          <div className="rounded-card border border-dashed border-border bg-card">
            <EmptyState
              icon={Users}
              title="Todavía no hay clientes"
              description="Agrégalos aquí o desde el cobro, con el botón de la persona. Así la nota de venta sale a su nombre."
              action={
                <Button className="mt-3 h-12 px-5 font-semibold" onClick={() => setCreating(true)}>
                  <UserPlus aria-hidden /> Agregar el primero
                </Button>
              }
            />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-card border border-dashed border-border bg-card px-4 py-10 text-center">
            <p className="text-body text-muted-foreground">Nadie coincide con “{query.trim()}”.</p>
            <Button variant="outline" className="h-12 px-5 font-semibold" onClick={() => setCreating(true)}>
              <UserPlus aria-hidden /> Crear cliente
            </Button>
          </div>
        ) : (
          <ul aria-label="Clientes" className="overflow-hidden rounded-card border border-border bg-card shadow-sm">
            <li
              aria-hidden
              className="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1.4fr)_5rem_7rem_6rem] gap-4 border-b border-border bg-secondary/60 px-4 py-2.5 text-caption font-semibold text-muted-foreground md:grid"
            >
              <span>Cliente</span>
              <span>Contacto</span>
              <span className="text-right">Visitas</span>
              <span className="text-right">Consumo</span>
              <span className="text-right">Última vez</span>
            </li>
            {filtered.map((c) => (
              <li key={c.id} className="border-b border-border last:border-b-0">
                <button
                  type="button"
                  onClick={() => setOpenId(c.id)}
                  className={cn(
                    posPressable,
                    "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 text-left hover:bg-muted/60 md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.4fr)_5rem_7rem_6rem]"
                  )}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <CustomerAvatar name={c.name} />
                    <span className="min-w-0">
                      <span className="block truncate text-body font-semibold text-foreground">{c.name}</span>
                      <span className="block truncate text-meta tabular-nums text-muted-foreground">
                        {ID_TYPE_LABEL[c.id_type]} {c.identification}
                      </span>
                    </span>
                  </span>
                  <span className="hidden min-w-0 text-body-sm text-muted-foreground md:block">
                    <span className="block truncate tabular-nums">{c.phone ?? "—"}</span>
                    {c.email && <span className="block truncate">{c.email}</span>}
                  </span>
                  <span className="hidden text-right text-body-sm tabular-nums text-foreground md:block">{c.visits}</span>
                  <span className="text-right text-body-sm font-semibold tabular-nums text-foreground">
                    {formatPrice(Number(c.total_spent))}
                    <span className="block text-meta font-normal text-muted-foreground md:hidden">
                      {c.visits === 1 ? "1 visita" : `${c.visits} visitas`}
                    </span>
                  </span>
                  <span className="hidden text-right text-body-sm text-muted-foreground md:block">
                    {c.last_visit ? formatShortDate(c.last_visit, timeZone) : "—"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <CustomerFormDialog
        restaurantId={restaurantId}
        open={creating}
        onOpenChange={setCreating}
        draft={draft}
        onSaved={saved}
      />

      <CustomerDetailSheet
        restaurantId={restaurantId}
        customerId={openId}
        timeZone={timeZone}
        onOpenChange={(open) => !open && setOpenId(null)}
        onSaved={() => router.refresh()}
      />
    </main>
  );
}
