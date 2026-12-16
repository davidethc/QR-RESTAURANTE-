"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ChevronRight, Loader2, Search, UserPlus, UserRound, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { posPressable } from "@/components/shared/pos-tone";
import { notify } from "@/lib/notifications";
import { searchCustomers, setBillCustomer } from "@/lib/actions/customers";
import { cleanIdentification } from "@/lib/ecuador-id";
import { cn } from "@/lib/utils";
import type { Bill } from "@/types/billing";
import type { Customer, CustomerSummary } from "@/types/customers";
import { CustomerFormDialog, type CustomerDraft } from "./customer-form-dialog";
import { CustomerAvatar } from "./customer-avatar";

const SEARCH_DELAY_MS = 250;

/**
 * "¿A nombre de quién?" en el cobro. Por defecto es consumidor final; un
 * toque abre la búsqueda (cédula, RUC o nombre) y, si no está, el "+"
 * crea el cliente sin salir del cobro.
 */
export function CustomerPicker({
  bill,
  onBillChange,
  className,
}: {
  bill: Bill;
  onBillChange: (bill: Bill) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<CustomerDraft | undefined>();
  const [saving, startSaving] = useTransition();
  const customer = bill.customer ?? null;

  function choose(next: Pick<Customer, "id" | "name"> | null) {
    startSaving(async () => {
      const r = await setBillCustomer(bill.id, next?.id ?? null);
      if (!r.ok) {
        notify.error(r.error);
        return;
      }
      onBillChange(r.data);
      setOpen(false);
      notify.success(next ? `A nombre de ${next.name}` : "Consumidor final");
    });
  }

  return (
    <>
      <div
        className={cn(
          "flex items-center gap-3 rounded-card border border-border bg-card px-3 py-2.5",
          className
        )}
      >
        {customer ? (
          <CustomerAvatar name={customer.name} />
        ) : (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground">
            <Users className="size-5" aria-hidden />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-caption font-medium text-muted-foreground">Cliente</p>
          <p className="truncate text-body font-semibold text-foreground">{customer ? customer.name : "Consumidor final"}</p>
          {customer?.tax_id && <p className="truncate text-meta tabular-nums text-muted-foreground">{customer.tax_id}</p>}
        </div>
        {customer && (
          <button
            type="button"
            disabled={saving}
            onClick={() => choose(null)}
            aria-label="Volver a consumidor final"
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
          >
            {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <X className="size-4" aria-hidden />}
          </button>
        )}
        <Button type="button" variant="outline" className="h-11 shrink-0 px-4 font-semibold" onClick={() => setOpen(true)}>
          {customer ? "Cambiar" : "Elegir"}
        </Button>
        <Button
          type="button"
          className="h-11 w-11 shrink-0 p-0"
          aria-label="Crear cliente"
          onClick={() => {
            setDraft(undefined);
            setCreating(true);
          }}
        >
          <UserPlus className="size-5" aria-hidden />
        </Button>
      </div>

      <CustomerSearchDialog
        open={open}
        onOpenChange={setOpen}
        restaurantId={bill.restaurant_id}
        currentId={customer?.id ?? null}
        saving={saving}
        onChoose={choose}
        onCreate={(d) => {
          setDraft(d);
          setCreating(true);
        }}
      />

      <CustomerFormDialog
        restaurantId={bill.restaurant_id}
        open={creating}
        onOpenChange={setCreating}
        draft={draft}
        onSaved={(c) => choose(c)}
      />
    </>
  );
}

function CustomerSearchDialog({
  open,
  onOpenChange,
  restaurantId,
  currentId,
  saving,
  onChoose,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  restaurantId: string;
  currentId: string | null;
  saving: boolean;
  onChoose: (customer: Pick<Customer, "id" | "name"> | null) => void;
  onCreate: (draft: CustomerDraft) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CustomerSummary[] | null>(null);
  const [loading, setLoading] = useState(false);
  const request = useRef(0);

  useEffect(() => {
    if (!open) return;
    const id = ++request.current;
    const term = query.trim();
    const timer = window.setTimeout(() => {
      setLoading(true);
      searchCustomers(restaurantId, term || undefined, 8).then((r) => {
        if (id !== request.current) return;
        setLoading(false);
        setResults(r.ok ? r.data : []);
      });
    }, term ? SEARCH_DELAY_MS : 0);
    return () => window.clearTimeout(timer);
  }, [open, query, restaurantId]);

  const term = query.trim();
  const looksLikeNumber = /^[\d\s.-]+$/.test(term);
  const draft: CustomerDraft = looksLikeNumber ? { identification: cleanIdentification(term) } : { name: term };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setQuery("");
      }}
    >
      <DialogContent className="flex max-h-[min(36rem,calc(100dvh-2rem))] flex-col gap-4 p-5 sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle className="text-title-sm">¿A nombre de quién?</DialogTitle>
          <DialogDescription className="text-body-sm">Busca por cédula, RUC o nombre.</DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            autoFocus
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ej: 1712345678 o María"
            aria-label="Buscar cliente"
            className="h-12 pl-11 text-body"
          />
          {loading && (
            <Loader2 className="absolute top-1/2 right-3.5 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden />
          )}
        </div>

        <ul className="-mx-1 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-1" aria-label="Clientes">
          {!term && (
            <li>
              <ResultRow
                active={currentId === null}
                disabled={saving}
                onClick={() => onChoose(null)}
                icon={
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                    <Users className="size-5" aria-hidden />
                  </span>
                }
                title="Consumidor final"
                detail="Sin datos del cliente"
              />
            </li>
          )}
          {(results ?? []).map((c) => (
            <li key={c.id}>
              <ResultRow
                active={currentId === c.id}
                disabled={saving}
                onClick={() => onChoose(c)}
                icon={<CustomerAvatar name={c.name} />}
                title={c.name}
                detail={c.identification}
              />
            </li>
          ))}
          {term && results && results.length === 0 && !loading && (
            <li className="rounded-card border border-dashed border-border px-4 py-5 text-center text-body-sm text-muted-foreground">
              No hay clientes con “{term}”.
            </li>
          )}
        </ul>

        <Button
          type="button"
          variant={term && results?.length === 0 ? "default" : "outline"}
          className="h-12 w-full text-body font-semibold"
          onClick={() => onCreate(term ? draft : {})}
        >
          <UserPlus aria-hidden /> {term && results?.length === 0 ? "Crear este cliente" : "Nuevo cliente"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function ResultRow({
  active,
  disabled,
  onClick,
  icon,
  title,
  detail,
}: {
  active: boolean;
  disabled: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  detail: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-current={active || undefined}
      className={cn(
        posPressable,
        "flex min-h-14 w-full items-center gap-3 rounded-control px-2.5 py-2 text-left hover:bg-muted disabled:opacity-60",
        active && "bg-primary/8 ring-1 ring-primary/30"
      )}
    >
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-semibold text-foreground">{title}</span>
        <span className="block truncate text-meta tabular-nums text-muted-foreground">{detail}</span>
      </span>
      {active ? (
        <UserRound className="size-4 shrink-0 text-primary" aria-label="Elegido" />
      ) : (
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      )}
    </button>
  );
}
