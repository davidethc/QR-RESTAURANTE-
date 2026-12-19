"use client";

import { useEffect, useState } from "react";
import { Archive, Loader2, Pencil, ShoppingBasket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { toneText } from "@/components/shared/pos-tone";
import { archiveIngredient, getStockMovements } from "@/lib/actions/inventory";
import { formatClock, formatShortDate } from "@/lib/customers";
import { CATEGORY_LABEL, daysLeftLabel, formatNumber, formatQuantity, formatUnitCost, MOVEMENT_LABEL, stockLevel, unitMany, unitOne } from "@/lib/inventory";
import { cn, formatPrice } from "@/lib/utils";
import type { Ingredient, StockMovement } from "@/types/inventory";
import { IngredientIcon, LEVEL_TONE, LevelChip } from "./ingredient-icon";

const PAGE = 30;

/** Ficha del insumo: cuánto hay, cuánto vale y todo lo que entró y salió. */
export function IngredientSheet({
  ingredient,
  timeZone,
  onOpenChange,
  onEdit,
  onBuy,
  onArchived,
}: {
  ingredient: Ingredient | null;
  timeZone: string;
  onOpenChange: (open: boolean) => void;
  onEdit: () => void;
  onBuy: () => void;
  onArchived: () => void;
}) {
  return (
    <Sheet open={ingredient !== null} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
        {ingredient && (
          <>
            <header className="flex flex-col gap-4 border-b border-border bg-card px-5 pb-5 pt-6">
              <div className="flex items-center gap-3 pr-8">
                <IngredientIcon category={ingredient.category} tone={LEVEL_TONE[stockLevel(ingredient)]} className="size-12" />
                <div className="min-w-0">
                  <SheetTitle className="truncate text-title-sm font-semibold">{ingredient.name}</SheetTitle>
                  <SheetDescription className="text-body-sm">
                    {CATEGORY_LABEL[ingredient.category]} · se mide en {unitMany(ingredient.unit)}
                  </SheetDescription>
                </div>
              </div>

              <div>
                <p className="flex flex-wrap items-center gap-2">
                  <span className={cn("text-title-lg font-semibold tabular-nums", toneText[LEVEL_TONE[stockLevel(ingredient)]])}>
                    {formatQuantity(ingredient.stock_qty, ingredient.unit)}
                  </span>
                  <LevelChip level={stockLevel(ingredient)} />
                </p>
                <p className="text-body-sm text-muted-foreground">
                  {daysLeftLabel(ingredient) ?? "Todavía no hay ventas para calcular cuánto dura"}
                </p>
              </div>

              <dl className="grid grid-cols-3 gap-2 text-body-sm">
                <Fact label={`Cuesta cada ${unitOne(ingredient.unit)}`} value={ingredient.avg_cost > 0 ? formatUnitCost(ingredient.avg_cost) : "Sin dato"} />
                <Fact label="Vale lo que hay" value={formatPrice(Math.max(0, ingredient.stock_qty) * ingredient.avg_cost)} />
                <Fact label="Lo usan" value={ingredient.dishes === 1 ? "1 plato" : `${ingredient.dishes} platos`} />
              </dl>

              <div className="flex gap-2">
                <Button className="h-12 flex-1 font-semibold" onClick={onBuy}>
                  <ShoppingBasket aria-hidden /> Registrar compra
                </Button>
                <Button variant="outline" className="h-12 px-4 font-semibold" onClick={onEdit}>
                  <Pencil aria-hidden /> Editar
                </Button>
              </div>
            </header>

            {/* La clave recarga el historial cuando una venta o compra mueve el stock. */}
            <History key={`${ingredient.id}:${ingredient.stock_qty}`} ingredient={ingredient} timeZone={timeZone} />

            <div className="border-t border-border bg-card px-5 py-3">
              <ConfirmDialog
                trigger={
                  <Button variant="ghost" className="h-11 w-full text-muted-foreground">
                    <Archive aria-hidden /> Quitar este insumo
                  </Button>
                }
                title={`¿Quitar «${ingredient.name}»?`}
                description="Deja de salir en el inventario. Lo que ya se vendió y compró se conserva en los reportes."
                confirmLabel="Quitar"
                destructive
                action={() => archiveIngredient(ingredient.id)}
                successMessage="Insumo quitado"
                onSuccess={onArchived}
              />
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-control border border-border bg-background px-2.5 py-2">
      <dt className="text-caption leading-tight text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-semibold tabular-nums text-foreground">{value}</dd>
    </div>
  );
}

function History({ ingredient, timeZone }: { ingredient: Ingredient; timeZone: string }) {
  const [rows, setRows] = useState<StockMovement[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let alive = true;
    getStockMovements(ingredient.id).then((r) => {
      if (!alive) return;
      if (!r.ok) return setError(r.error);
      setRows(r.data);
      setMore(r.data.length === PAGE);
    });
    return () => {
      alive = false;
    };
  }, [ingredient.id]);

  async function loadMore() {
    if (!rows?.length || loadingMore) return;
    setLoadingMore(true);
    const r = await getStockMovements(ingredient.id, rows[rows.length - 1].id);
    setLoadingMore(false);
    if (!r.ok) return setError(r.error);
    setRows([...rows, ...r.data]);
    setMore(r.data.length === PAGE);
  }

  return (
    <section aria-label="Historial" className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
      <h3 className="mb-2 text-body font-semibold text-foreground">Lo que entró y salió</h3>
      {error && <p role="alert" className="text-body-sm text-money-out-soft-foreground">{error}</p>}
      {!rows && !error && (
        <p role="status" className="flex justify-center py-8">
          <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Cargando el historial" />
        </p>
      )}
      {rows?.length === 0 && <p className="py-6 text-body-sm text-muted-foreground">Sin movimientos todavía. Las compras y las ventas aparecen aquí.</p>}
      {rows && rows.length > 0 && (
        <ul className="flex flex-col divide-y divide-border">
          {rows.map((m) => (
            <li key={m.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-body-sm font-medium text-foreground">{m.detail ?? MOVEMENT_LABEL[m.type]}</p>
                <p className="truncate text-caption text-muted-foreground">
                  {m.detail && `${MOVEMENT_LABEL[m.type]} · `}
                  {formatShortDate(m.created_at, timeZone)}, {formatClock(m.created_at, timeZone)}
                  {m.by && ` · ${m.by}`}
                </p>
              </div>
              <div className="shrink-0 text-right tabular-nums">
                <p className={cn("text-body-sm font-semibold", m.quantity > 0 ? toneText["money-in"] : toneText["money-out"])}>
                  {m.quantity > 0 && "+"}
                  {formatQuantity(m.quantity, ingredient.unit, "short")}
                </p>
                <p className="text-caption text-muted-foreground">quedan {formatNumber(m.stock_after)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {more && (
        <Button variant="outline" className="mt-3 h-11 w-full" onClick={loadMore} disabled={loadingMore}>
          {loadingMore && <Loader2 className="animate-spin" aria-hidden />} Ver más
        </Button>
      )}
    </section>
  );
}
