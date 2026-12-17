"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, ChevronRight, CircleCheck, Loader2, PencilLine, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { posPressable } from "@/components/shared/pos-tone";
import { saveRecipes } from "@/lib/actions/inventory";
import { formatQuantity } from "@/lib/inventory";
import { isComplete, suggestRecipe, type RecipeSuggestion } from "@/lib/inventory-suggest";
import { notify } from "@/lib/notifications";
import { cn } from "@/lib/utils";
import type { Ingredient, IngredientUnit, Recipe } from "@/types/inventory";
import { TodaySection } from "../../today/_components/today-blocks";
import { RecipeEditorDialog } from "./recipe-editor-dialog";

export const recipeTitle = (r: Pick<Recipe, "name" | "variant_name">) => (r.variant_name ? `${r.name} · ${r.variant_name}` : r.name);

/** "½ Cuy + ¼ Gallina" · "½ lb Cecina". */
export function recipeText(
  items: { ingredientId: string; quantity: number | null; unit: IngredientUnit }[],
  ingredients: ReadonlyMap<string, Pick<Ingredient, "name" | "unit">>
): string {
  return items
    .map((i) => {
      const name = ingredients.get(i.ingredientId)?.name ?? "Insumo";
      if (i.quantity === null) return `¿cuánto? ${name}`;
      const amount = formatQuantity(i.quantity, i.unit, "short");
      return `${i.unit === "unit" ? amount.replace(/ u$/, "") : amount} ${name}`;
    })
    .join(" + ");
}

/**
 * Los platos sin resolver, en tres montones: los que el nombre ya dice cuánto
 * gastan y los que no descuentan (se confirman de un toque), y los que hay que
 * completar uno por uno. Tocar un plato lo abre.
 */
export function RecipeResolver({
  restaurantId,
  recipes,
  ingredients,
}: {
  restaurantId: string;
  recipes: Recipe[];
  ingredients: Ingredient[];
}) {
  const router = useRouter();
  const [queue, setQueue] = useState<{ ids: string[]; index: number } | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  /** Guardados que el servidor aún no ha devuelto: no vuelven a salir como pendientes. */
  const [savedIds, setSavedIds] = useState<ReadonlySet<string>>(new Set());

  const byId = useMemo(() => new Map(ingredients.map((i) => [i.id, i])), [ingredients]);
  const pending = useMemo(
    () =>
      recipes
        .filter((r) => r.tracks === null && !savedIds.has(r.variant_id))
        .map((recipe) => ({ recipe, suggestion: suggestRecipe(recipe, ingredients) })),
    [recipes, ingredients, savedIds]
  );
  const ready = pending.filter((p) => p.suggestion.kind === "recipe" && isComplete(p.suggestion));
  const toFill = pending.filter((p) => p.suggestion.kind === "recipe" && !isComplete(p.suggestion));
  const none = pending.filter((p) => p.suggestion.kind === "none");

  async function saveAll(group: string, rows: { recipe: Recipe; suggestion: RecipeSuggestion }[]) {
    if (saving) return;
    setSaving(group);
    const r = await saveRecipes({
      restaurantId,
      recipes: rows.map(({ recipe, suggestion }) => ({
        variantId: recipe.variant_id,
        tracks: suggestion.kind === "recipe",
        items: suggestion.kind === "recipe" ? suggestion.items.map((i) => ({ ingredientId: i.ingredientId, quantity: i.quantity ?? 0, unit: i.unit })) : [],
      })),
    });
    setSaving(null);
    if (!r.ok) return notify.error(r.error);
    markSaved(rows.map((x) => x.recipe.variant_id));
    notify.success(rows.length === 1 ? "1 plato listo" : `${rows.length} platos listos`);
  }

  function markSaved(ids: string[]) {
    setSavedIds((all) => new Set([...all, ...ids]));
    router.refresh();
  }

  if (pending.length === 0 && !queue) return null;

  const editing = queue ? recipes.find((r) => r.variant_id === queue.ids[queue.index]) ?? null : null;
  const open = (ids: string[]) => setQueue({ ids, index: 0 });

  return (
    <div className="flex flex-col gap-4">
      {ready.length > 0 && (
        <TodaySection id="recipes-ready" title={`Revisa y confirma (${ready.length})`} icon={Sparkles}>
          <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center">
            <p className="min-w-0 flex-1 text-body-sm text-muted-foreground">Lo sacamos del nombre del plato. Si alguno está mal, tócalo para corregirlo.</p>
            <Button className="h-12 px-5 font-semibold" disabled={saving !== null} onClick={() => void saveAll("ready", ready)}>
              {saving === "ready" ? <Loader2 className="animate-spin" aria-hidden /> : <CircleCheck aria-hidden />}
              Están bien, guardar
            </Button>
          </div>
          <PendingList rows={ready} byId={byId} onOpen={(id) => open([id])} />
        </TodaySection>
      )}

      {none.length > 0 && (
        <TodaySection id="recipes-none" title={`No descuentan (${none.length})`} icon={Ban}>
          <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
            <p className="min-w-0 flex-1 text-body-sm text-muted-foreground">
              Guarniciones, jugos, café y postres: se venden sin llevar la cuenta. Toca uno si quieres ponerle receta.
            </p>
            <Button variant="outline" className="h-12 px-5 font-semibold" disabled={saving !== null} onClick={() => void saveAll("none", none)}>
              {saving === "none" ? <Loader2 className="animate-spin" aria-hidden /> : <CircleCheck aria-hidden />}
              Así está bien
            </Button>
          </div>
          <ul className="flex flex-wrap gap-2 px-4 pb-4">
            {none.map(({ recipe }) => (
              <li key={recipe.variant_id}>
                <button
                  type="button"
                  onClick={() => open([recipe.variant_id])}
                  className={cn(posPressable, "min-h-11 rounded-full border border-border bg-background px-4 text-body-sm font-medium text-foreground hover:border-border-strong")}
                >
                  {recipeTitle(recipe)}
                </button>
              </li>
            ))}
          </ul>
        </TodaySection>
      )}

      {toFill.length > 0 && (
        <TodaySection id="recipes-fill" title={`Dinos cuánto llevan (${toFill.length})`} icon={PencilLine}>
          <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center">
            <p className="min-w-0 flex-1 text-body-sm text-muted-foreground">Sabemos qué llevan, pero el nombre no dice cuánto. Son preguntas cortas, una por plato.</p>
            <Button className="h-12 px-5 font-semibold" onClick={() => open(toFill.map((p) => p.recipe.variant_id))}>
              Completar uno por uno
            </Button>
          </div>
          <PendingList rows={toFill} byId={byId} onOpen={(id) => open([id])} />
        </TodaySection>
      )}

      <RecipeEditorDialog
        restaurantId={restaurantId}
        recipe={editing}
        suggestion={editing ? suggestRecipe(editing, ingredients) : undefined}
        ingredients={ingredients}
        progress={queue && queue.ids.length > 1 ? { position: queue.index + 1, total: queue.ids.length } : undefined}
        onOpenChange={(o) => !o && setQueue(null)}
        onSaved={(id) => {
          setQueue((q) => (q && q.index + 1 < q.ids.length ? { ...q, index: q.index + 1 } : null));
          markSaved([id]);
        }}
        onIngredientCreated={() => router.refresh()}
      />
    </div>
  );
}

function PendingList({
  rows,
  byId,
  onOpen,
}: {
  rows: { recipe: Recipe; suggestion: RecipeSuggestion }[];
  byId: ReadonlyMap<string, Ingredient>;
  onOpen: (variantId: string) => void;
}) {
  return (
    <ul className="divide-y divide-border">
      {rows.map(({ recipe, suggestion }) => (
        <li key={recipe.variant_id}>
          <button
            type="button"
            onClick={() => onOpen(recipe.variant_id)}
            className={cn(posPressable, "flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-muted/60 active:scale-100")}
          >
            <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-4">
              <span className="block truncate text-body font-semibold text-foreground sm:flex-1">{recipeTitle(recipe)}</span>
              <span className="block truncate text-body-sm text-muted-foreground sm:flex-1">
                {suggestion.kind === "recipe" && recipeText(suggestion.items, byId)}
              </span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}
