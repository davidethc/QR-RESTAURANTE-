"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Boxes, Coins, PauseCircle, Plus, Search, ShoppingBasket, TriangleAlert, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/empty-state";
import { posPressable, toneBar, toneSoft, toneText } from "@/components/shared/pos-tone";
import { StatusMetric, StatusPill, StatusStrip } from "@/components/shared/status-strip";
import {
  byCategory, CATEGORY_LABEL, daysLeftLabel, formatQuantity, formatUnitCost, INGREDIENT_CATEGORIES, stockLevel, stockValue, unitOne,
  type StockLevel,
} from "@/lib/inventory";
import { cn, formatPrice, normalizeText } from "@/lib/utils";
import type { Ingredient, IngredientCategory, Inventory } from "@/types/inventory";
import { IngredientFormDialog } from "./ingredient-form-dialog";
import { IngredientIcon, LEVEL_TONE, LevelChip } from "./ingredient-icon";
import { IngredientSheet } from "./ingredient-sheet";
import { InventoryLive } from "./inventory-live";
import { InventoryTabs } from "./inventory-tabs";
import { PurchaseWizard } from "./purchase-wizard";
import { InventorySettingsButton } from "./settings-dialog";

const LEVEL_ORDER: Record<StockLevel, number> = { out: 0, low: 1, ok: 2 };
type Filter = "all" | "low" | IngredientCategory;

/** Stock: cuánto hay de cada cosa, primero lo que se acabó o queda poco. */
export function StockWorkspace({
  restaurantId,
  timeZone,
  inventory,
}: {
  restaurantId: string;
  timeZone: string;
  inventory: Inventory;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<{ ingredient: Ingredient | null } | null>(null);
  const [buying, setBuying] = useState<string[] | null>(null);

  const { ingredients } = inventory;
  const rows = useMemo(
    () =>
      byCategory(ingredients)
        .map((i) => ({ ...i, level: stockLevel(i) }))
        .sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]),
    [ingredients]
  );
  const out = rows.filter((r) => r.level === "out").length;
  const low = rows.filter((r) => r.level === "low").length;
  const categories = INGREDIENT_CATEGORIES.filter((c) => rows.some((r) => r.category === c.value));

  const filtered = useMemo(() => {
    const term = normalizeText(query.trim());
    return rows.filter(
      (r) =>
        (filter === "all" || (filter === "low" ? r.level !== "ok" : r.category === filter)) &&
        (!term || normalizeText(r.name).includes(term))
    );
  }, [rows, filter, query]);

  const open = ingredients.find((i) => i.id === openId) ?? null;

  return (
    <main data-caja className="min-h-full bg-background">
      <h1 className="sr-only">Inventario</h1>
      <InventoryLive />
      <StatusStrip
        status={
          <StatusPill
            tone={!inventory.enabled ? "neutral" : out > 0 ? "money-out" : low > 0 ? "attention" : "money-in"}
            icon={inventory.enabled ? Boxes : PauseCircle}
            title="Inventario"
            detail={inventory.enabled ? "Se descuenta con cada pedido" : "En pausa"}
          />
        }
        metrics={
          <>
            <StatusMetric label="Vale lo que hay" value={formatPrice(stockValue(ingredients))} icon={Coins} />
            <StatusMetric label="Queda poco" value={String(low)} tone={low > 0 ? "attention" : "neutral"} icon={TriangleAlert} />
            <StatusMetric label="Se acabó" value={String(out)} tone={out > 0 ? "money-out" : "neutral"} icon={XCircle} />
          </>
        }
        actions={
          <>
            <Button className="h-12 px-5 text-body font-semibold" onClick={() => setBuying([])}>
              <ShoppingBasket aria-hidden /> Registrar compra
            </Button>
            <InventorySettingsButton restaurantId={restaurantId} enabled={inventory.enabled} autoSoldOut={inventory.auto_sold_out} />
          </>
        }
      />

      <div className="flex flex-col gap-4 px-4 pb-12 pt-4 md:px-6">
        <InventoryTabs active="stock" />

        {!inventory.enabled && (
          <Notice icon={PauseCircle} tone="info" text="El inventario está en pausa: los pedidos no descuentan insumos. Enciéndelo en los ajustes, arriba a la derecha." />
        )}
        {inventory.pending_recipes > 0 && (
          <Notice
            icon={TriangleAlert}
            tone="attention"
            text={
              inventory.pending_recipes === 1
                ? "Hay 1 plato sin receta: se vende, pero no descuenta nada."
                : `Hay ${inventory.pending_recipes} platos sin receta: se venden, pero no descuentan nada.`
            }
            href="/inventory/recetas"
            cta="Ponerles receta"
          />
        )}

        <div className="flex flex-col gap-3">
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1 lg:max-w-sm">
              <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar insumo"
                aria-label="Buscar insumo"
                className="h-12 rounded-card bg-card pl-12 text-body"
              />
            </div>
            <Button variant="outline" className="h-12 shrink-0 px-4 font-semibold lg:ml-auto" onClick={() => setForm({ ingredient: null })}>
              <Plus aria-hidden />
              <span>
                Agregar<span className="max-sm:sr-only"> insumo</span>
              </span>
            </Button>
          </div>
          <div role="radiogroup" aria-label="Filtrar" className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
            {[
              { value: "all" as Filter, label: "Todos", count: rows.length },
              { value: "low" as Filter, label: "Por comprar", count: out + low },
              ...categories.map((c) => ({ value: c.value as Filter, label: c.label, count: rows.filter((r) => r.category === c.value).length })),
            ].map((f) => {
              const active = filter === f.value;
              return (
                <button
                  key={f.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setFilter(f.value)}
                  className={cn(
                    posPressable,
                    "flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-body-sm font-semibold",
                    active ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground hover:border-border-strong"
                  )}
                >
                  {f.label}
                  <span className={cn("tabular-nums text-caption", active ? "text-background/80" : "text-muted-foreground")}>{f.count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {filter === "low" && filtered.length > 0 && (
          <Button className="h-12 self-start px-5 font-semibold" onClick={() => setBuying(filtered.map((r) => r.id))}>
            <ShoppingBasket aria-hidden /> Comprar {filtered.length === 1 ? "este" : `estos ${filtered.length}`}
          </Button>
        )}

        {filtered.length === 0 ? (
          <div className="rounded-card border border-dashed border-border bg-card">
            <EmptyState
              icon={Boxes}
              title={filter === "low" && !query.trim() ? "No falta nada" : rows.length === 0 ? "Todavía no hay insumos" : "Ningún insumo coincide"}
              description={filter === "low" && !query.trim() ? "Todo está por encima del mínimo." : rows.length === 0 ? "Agrega lo que compras y se va gastando." : "Prueba con otra palabra o crea uno nuevo."}
              action={
                filter === "low" && !query.trim() ? undefined : (
                  <Button variant="outline" className="h-12 px-5 font-semibold" onClick={() => setForm({ ingredient: null })}>
                    <Plus aria-hidden /> Agregar insumo
                  </Button>
                )
              }
            />
          </div>
        ) : (
          <ul aria-label="Insumos" className="overflow-hidden rounded-card border border-border bg-card shadow-sm">
            <li aria-hidden className={cn(GRID, "hidden border-b border-border bg-secondary/60 px-4 py-2.5 text-caption font-semibold text-muted-foreground md:grid")}>
              <span>Insumo</span>
              <span>Cuánto dura</span>
              <span className="text-right">Cuesta</span>
              <span className="text-right">Vale</span>
              <span className="text-right">Hay</span>
            </li>
            {filtered.map((i) => (
              <li key={i.id} className="border-b border-border last:border-b-0">
                <button
                  type="button"
                  onClick={() => setOpenId(i.id)}
                  className={cn(posPressable, "relative grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-3 text-left hover:bg-muted/60 active:scale-100", GRID_MD)}
                >
                  {i.level !== "ok" && <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1", toneBar[LEVEL_TONE[i.level]])} />}
                  <span className="flex min-w-0 items-center gap-3">
                    <IngredientIcon category={i.category} tone={LEVEL_TONE[i.level]} />
                    <span className="min-w-0">
                      <span className="block truncate text-body font-semibold text-foreground">{i.name}</span>
                      <span className="block truncate text-meta text-muted-foreground">
                        {i.dishes === 0 ? "Ningún plato lo usa" : `${CATEGORY_LABEL[i.category]} · ${i.dishes === 1 ? "1 plato" : `${i.dishes} platos`}`}
                      </span>
                    </span>
                  </span>
                  <span className="hidden truncate text-body-sm text-muted-foreground md:block">{daysLeftLabel(i) ?? "—"}</span>
                  <span className="hidden text-right text-body-sm tabular-nums text-foreground md:block">
                    {i.avg_cost > 0 ? (
                      <>
                        {formatUnitCost(i.avg_cost)} <span className="text-muted-foreground">/ {unitOne(i.unit)}</span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">Sin costo</span>
                    )}
                  </span>
                  <span className="hidden text-right text-body-sm tabular-nums text-muted-foreground md:block">
                    {formatPrice(Math.max(0, i.stock_qty) * i.avg_cost)}
                  </span>
                  <span className="flex flex-col items-end gap-1 text-right">
                    <span className={cn("text-lead font-semibold leading-tight tabular-nums", toneText[LEVEL_TONE[i.level]])}>
                      {formatQuantity(i.stock_qty, i.unit)}
                    </span>
                    <LevelChip level={i.level} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <IngredientSheet
        ingredient={open}
        timeZone={timeZone}
        onOpenChange={(o) => !o && setOpenId(null)}
        onEdit={() => setForm({ ingredient: open })}
        onBuy={() => {
          if (!open) return;
          setBuying([open.id]);
          setOpenId(null);
        }}
        onArchived={() => {
          setOpenId(null);
          router.refresh();
        }}
      />
      <IngredientFormDialog
        restaurantId={restaurantId}
        open={form !== null}
        onOpenChange={(o) => !o && setForm(null)}
        ingredient={form?.ingredient ?? null}
        draftName={form?.ingredient ? "" : query.trim()}
        onSaved={() => router.refresh()}
      />
      <PurchaseWizard restaurantId={restaurantId} open={buying !== null} presetIds={buying ?? []} onOpenChange={(o) => !o && setBuying(null)} />
    </main>
  );
}

const GRID = "grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_9rem_6.5rem_9rem] gap-4";
const GRID_MD = "md:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_9rem_6.5rem_9rem]";

export function Notice({
  icon: Icon,
  tone,
  text,
  href,
  cta,
}: {
  icon: React.ComponentType<{ className?: string }>;
  tone: "info" | "attention";
  text: string;
  href?: string;
  cta?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-3 rounded-card border px-4 py-3", toneSoft[tone])}>
      <Icon className="size-5 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1 basis-56 text-body-sm">{text}</p>
      {href && (
        <Link href={href} className={cn(posPressable, "inline-flex min-h-11 items-center rounded-button bg-card px-4 text-body-sm font-semibold text-foreground")}>
          {cta}
        </Link>
      )}
    </div>
  );
}
