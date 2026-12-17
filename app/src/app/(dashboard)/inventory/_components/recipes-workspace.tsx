"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Percent, ScrollText, Search, SearchX, TriangleAlert } from "lucide-react";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/empty-state";
import { posPressable, toneText } from "@/components/shared/pos-tone";
import { SegmentedControl } from "@/components/shared/segmented-control";
import { StatusMetric, StatusPill, StatusStrip } from "@/components/shared/status-strip";
import { marginPercent, recipeCost } from "@/lib/inventory";
import { cn, formatPrice, normalizeText } from "@/lib/utils";
import type { Ingredient, Recipe } from "@/types/inventory";
import { InventoryTabs } from "./inventory-tabs";
import { RecipeEditorDialog } from "./recipe-editor-dialog";
import { RecipeResolver, recipeText, recipeTitle } from "./recipe-resolver";

/** Por debajo de esto, el plato casi no deja ganancia. */
const LOW_MARGIN = 30;

/** Recetas: qué gasta cada plato, cuánto cuesta prepararlo y cuánto deja. */
export function RecipesWorkspace({
  restaurantId,
  recipes,
  ingredients,
}: {
  restaurantId: string;
  recipes: Recipe[];
  ingredients: Ingredient[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "low" | "off">("all");
  const [editing, setEditing] = useState<string | null>(null);

  const byId = useMemo(() => new Map(ingredients.map((i) => [i.id, i])), [ingredients]);
  const rows = useMemo(
    () =>
      recipes
        .filter((r) => r.tracks !== null)
        .map((r) => {
          const { cost, incomplete } = recipeCost(r.items, byId);
          const known = r.tracks === true && !incomplete;
          return { ...r, cost: known ? cost : null, margin: known ? marginPercent(r.price, cost) : null };
        }),
    [recipes, byId]
  );
  const pending = recipes.filter((r) => r.tracks === null).length;
  const tracked = rows.filter((r) => r.tracks);
  const isLow = (r: { margin: number | null }) => r.margin !== null && r.margin < LOW_MARGIN;
  const lowMargin = tracked.filter(isLow).length;

  const groups = useMemo(() => {
    const term = normalizeText(query.trim());
    const map = new Map<string, typeof rows>();
    for (const r of rows) {
      if (term && !normalizeText(recipeTitle(r)).includes(term)) continue;
      if (filter === "off" ? r.tracks : filter === "low" && !(r.margin !== null && r.margin < LOW_MARGIN)) continue;
      const key = r.category ?? "Sin categoría";
      map.set(key, [...(map.get(key) ?? []), r]);
    }
    return [...map.entries()];
  }, [rows, query, filter]);

  return (
    <main data-caja className="min-h-full bg-background">
      <h1 className="sr-only">Recetas</h1>
      <StatusStrip
        status={<StatusPill tone={pending > 0 ? "attention" : "info"} icon={ScrollText} title="Recetas" detail="Qué gasta cada plato" />}
        metrics={
          <>
            <StatusMetric label="Descuentan" value={String(tracked.length)} tone="info" icon={ScrollText} />
            <StatusMetric label="No descuentan" value={String(rows.length - tracked.length)} icon={Ban} />
            {pending > 0 && <StatusMetric label="Sin resolver" value={String(pending)} tone="attention" icon={TriangleAlert} />}
            {lowMargin > 0 && <StatusMetric label="Dejan poco" value={String(lowMargin)} tone="money-out" icon={Percent} />}
          </>
        }
      />
      <div className="flex flex-col gap-4 px-4 pb-12 pt-4 md:px-6">
        <InventoryTabs active="recetas" />

        <RecipeResolver restaurantId={restaurantId} recipes={recipes} ingredients={ingredients} />

        {rows.length > 0 && (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative sm:w-80">
              <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar plato" aria-label="Buscar plato" className="h-12 rounded-card bg-card pl-12 text-body" />
            </div>
            <div className="self-start">
              <SegmentedControl
                aria-label="Filtrar platos"
                value={filter}
                onValueChange={setFilter}
                options={[
                  { value: "all", label: "Todos" },
                  { value: "low", label: `Dejan poco (${lowMargin})` },
                  { value: "off", label: `No descuentan (${rows.length - tracked.length})` },
                ]}
              />
            </div>
          </div>
        )}

        {rows.length > 0 && groups.length === 0 && (
          <div className="rounded-card border border-dashed border-border bg-card">
            <EmptyState icon={SearchX} title={filter === "low" && !query.trim() ? "Ningún plato deja poco" : "Ningún plato coincide"} description={filter === "low" && !query.trim() ? `Todos dejan más del ${LOW_MARGIN}% de su precio.` : "Prueba con otra palabra o quita el filtro."} />
          </div>
        )}

        {groups.map(([category, dishes]) => (
          <section key={category} aria-label={category} className="flex flex-col gap-2">
            <h2 className="text-body font-semibold text-foreground">{category}</h2>
            <ul className="overflow-hidden rounded-card border border-border bg-card shadow-sm">
              {dishes.map((r) => (
                <li key={r.variant_id} className="border-b border-border last:border-b-0">
                  <button
                    type="button"
                    onClick={() => setEditing(r.variant_id)}
                    className={cn(posPressable, "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-3 text-left hover:bg-muted/60 active:scale-100 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.5fr)_5.5rem_5.5rem_7rem]")}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-body font-semibold text-foreground">{recipeTitle(r)}</span>
                      <span className="block truncate text-meta text-muted-foreground md:hidden">{describe(r, byId)}</span>
                    </span>
                    <span className="hidden truncate text-body-sm text-muted-foreground md:block">{describe(r, byId)}</span>
                    <Figure label="Cuesta" value={r.cost !== null ? formatPrice(r.cost) : "—"} className="hidden md:flex" />
                    <Figure label="Se vende" value={formatPrice(r.price)} className="hidden md:flex" />
                    <span className="flex flex-col items-end">
                      <span className="text-caption text-muted-foreground">Te queda</span>
                      <span className={cn("text-body font-semibold tabular-nums", r.margin !== null && toneText[r.margin < LOW_MARGIN ? "money-out" : "money-in"])}>
                        {r.cost !== null ? formatPrice(r.price - r.cost) : "—"}
                        {r.margin !== null && <span className="ml-1 text-caption font-medium">{Math.round(r.margin)}%</span>}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <RecipeEditorDialog
        restaurantId={restaurantId}
        recipe={recipes.find((r) => r.variant_id === editing) ?? null}
        ingredients={ingredients}
        onOpenChange={(o) => !o && setEditing(null)}
        onSaved={() => {
          setEditing(null);
          router.refresh();
        }}
        onIngredientCreated={() => router.refresh()}
      />
    </main>
  );
}

function describe(r: Recipe, byId: ReadonlyMap<string, Ingredient>): string {
  if (!r.tracks) return "No descuenta";
  return recipeText(r.items.map((i) => ({ ingredientId: i.ingredient_id, quantity: i.quantity, unit: i.unit })), byId);
}

function Figure({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <span className={cn("flex-col items-end", className)}>
      <span className="text-caption text-muted-foreground">{label}</span>
      <span className="text-body-sm tabular-nums text-foreground">{value}</span>
    </span>
  );
}
