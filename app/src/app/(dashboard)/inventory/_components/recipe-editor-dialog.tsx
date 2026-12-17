"use client";

import { useMemo, useState } from "react";
import { Ban, Loader2, Plus, ScrollText, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ChoiceCards } from "@/components/shared/choice-card";
import { posPressable, toneSoft } from "@/components/shared/pos-tone";
import { saveRecipes } from "@/lib/actions/inventory";
import {
  byCategory, compatibleUnits, convertQuantity, formatNumber, marginPercent, parseQuantity, quantityToText, recipeCost, unitMany, unitShort,
} from "@/lib/inventory";
import type { RecipeSuggestion } from "@/lib/inventory-suggest";
import { notify } from "@/lib/notifications";
import { cn, formatPrice, normalizeText } from "@/lib/utils";
import type { Ingredient, IngredientUnit, Recipe } from "@/types/inventory";
import { AmountInput } from "./amount-input";
import { IngredientFormDialog } from "./ingredient-form-dialog";
import { IngredientIcon } from "./ingredient-icon";

type Line = { ingredientId: string; text: string; unit: IngredientUnit };

/**
 * Receta de un plato: cuánto gasta de cada insumo, o "no descuenta". Con
 * `progress` es parte de una fila de pendientes: al guardar pasa al siguiente.
 */
export function RecipeEditorDialog({
  restaurantId,
  recipe,
  suggestion,
  ingredients,
  progress,
  onOpenChange,
  onSaved,
  onIngredientCreated,
}: {
  restaurantId: string;
  recipe: Recipe | null;
  suggestion?: RecipeSuggestion;
  ingredients: Ingredient[];
  progress?: { position: number; total: number };
  onOpenChange: (open: boolean) => void;
  onSaved: (variantId: string) => void;
  onIngredientCreated: () => void;
}) {
  return (
    <Dialog open={recipe !== null} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 overflow-hidden rounded-none p-0 sm:h-auto sm:max-h-[94dvh] sm:max-w-xl sm:rounded-card"
        onInteractOutside={(e) => e.preventDefault()}
      >
        {recipe && (
          <RecipeEditor
            key={recipe.variant_id}
            restaurantId={restaurantId}
            recipe={recipe}
            suggestion={suggestion}
            ingredients={ingredients}
            progress={progress}
            onCancel={() => onOpenChange(false)}
            onSaved={() => onSaved(recipe.variant_id)}
            onIngredientCreated={onIngredientCreated}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function initialLines(recipe: Recipe, suggestion: RecipeSuggestion | undefined): Line[] {
  if (recipe.tracks) return recipe.items.map((i) => ({ ingredientId: i.ingredient_id, text: quantityToText(i.quantity), unit: i.unit }));
  if (recipe.tracks === null && suggestion?.kind === "recipe") {
    return suggestion.items.map((i) => ({ ingredientId: i.ingredientId, text: quantityToText(i.quantity), unit: i.unit }));
  }
  return [];
}

function RecipeEditor({
  restaurantId,
  recipe,
  suggestion,
  ingredients,
  progress,
  onCancel,
  onSaved,
  onIngredientCreated,
}: {
  restaurantId: string;
  recipe: Recipe;
  suggestion: RecipeSuggestion | undefined;
  ingredients: Ingredient[];
  progress?: { position: number; total: number };
  onCancel: () => void;
  onSaved: () => void;
  onIngredientCreated: () => void;
}) {
  const [lines, setLines] = useState<Line[]>(() => initialLines(recipe, suggestion));
  const [tracks, setTracks] = useState<"yes" | "no" | null>(() =>
    recipe.tracks === null ? (suggestion?.kind === "recipe" ? "yes" : null) : recipe.tracks ? "yes" : "no"
  );
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const byId = useMemo(() => new Map(ingredients.map((i) => [i.id, i])), [ingredients]);
  const parsed = lines.map((l) => {
    const ingredient = byId.get(l.ingredientId);
    const quantity = parseQuantity(l.text);
    return {
      ...l,
      ingredient,
      quantity: quantity !== null && quantity > 0 ? quantity : null,
      stock: quantity !== null && ingredient ? convertQuantity(quantity, l.unit, ingredient.unit) : 0,
    };
  });
  const incomplete = parsed.find((l) => l.quantity === null);
  const { cost, incomplete: costUnknown } = recipeCost(parsed.map((l) => ({ ingredient_id: l.ingredientId, stock_quantity: l.stock })), byId);
  const margin = marginPercent(recipe.price, cost);

  const missing =
    tracks === null
      ? "Elige si gasta insumos"
      : tracks === "no"
        ? null
        : lines.length === 0
          ? "Agrega lo que lleva"
          : incomplete
            ? `Escribe cuánto lleva de ${incomplete.ingredient?.name ?? "cada insumo"}`
            : null;

  const options = useMemo(() => {
    const used = new Set(lines.map((l) => l.ingredientId));
    const term = normalizeText(query.trim());
    return byCategory(ingredients).filter((i) => !used.has(i.id) && (!term || normalizeText(i.name).includes(term)));
  }, [ingredients, lines, query]);

  const add = (id: string, unit: IngredientUnit) => {
    setLines((all) => [...all, { ingredientId: id, text: "", unit }]);
    setQuery("");
  };
  const patch = (id: string, change: Partial<Line>) =>
    setLines((all) => all.map((l) => (l.ingredientId === id ? { ...l, ...change } : l)));

  async function save() {
    if (missing || pending) return;
    setPending(true);
    setError(null);
    const r = await saveRecipes({
      restaurantId,
      recipes: [
        {
          variantId: recipe.variant_id,
          tracks: tracks === "yes",
          items: tracks === "yes" ? parsed.map((l) => ({ ingredientId: l.ingredientId, quantity: l.quantity ?? 0, unit: l.unit })) : [],
        },
      ],
    });
    setPending(false);
    if (!r.ok) return setError(r.error);
    if (!progress) notify.success("Receta guardada");
    onSaved();
  }

  const last = progress ? progress.position >= progress.total : true;

  return (
    <>
      <DialogHeader className="border-b border-border px-5 pt-5 pb-4 text-left">
        {progress && (
          <p className="text-body-sm font-semibold text-muted-foreground tabular-nums">
            Plato {progress.position} de {progress.total}
          </p>
        )}
        <DialogTitle className="pr-8 text-title-sm leading-snug">{recipe.variant_name ? `${recipe.name} · ${recipe.variant_name}` : recipe.name}</DialogTitle>
        <DialogDescription className="text-body-sm">Se vende a {formatPrice(recipe.price)}. ¿Qué gasta cada porción?</DialogDescription>
      </DialogHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-5">
        <ChoiceCards
          label="¿Gasta insumos?"
          size="md"
          columns={2}
          value={tracks}
          onChange={setTracks}
          options={[
            { value: "yes", title: "Gasta insumos", description: "Se descuentan con cada pedido.", icon: ScrollText, tone: "info" },
            { value: "no", title: "No descuenta", description: "Arroz, jugos, café: no se lleva la cuenta.", icon: Ban },
          ]}
        />

        {tracks === "yes" && (
          <>
            {parsed.length > 0 && (
              <ul className="flex flex-col gap-3">
                {parsed.map((l, index) => {
                  const i = l.ingredient;
                  if (!i) return null;
                  const units = compatibleUnits(i.unit);
                  return (
                    <li key={i.id} className="rounded-card border border-border bg-card p-3 shadow-sm">
                      <div className="flex items-center gap-3">
                        <IngredientIcon category={i.category} />
                        <p className="min-w-0 flex-1 truncate text-body font-semibold text-foreground">{i.name}</p>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-11 text-muted-foreground"
                          aria-label={`Quitar ${i.name}`}
                          onClick={() => setLines((all) => all.filter((x) => x.ingredientId !== i.id))}
                        >
                          <Trash2 aria-hidden />
                        </Button>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <AmountInput
                          aria-label={`Cuánto ${i.name} lleva`}
                          autoFocus={l.text === "" && parsed.findIndex((p) => p.text === "") === index}
                          value={l.text}
                          onChange={(text) => patch(i.id, { text })}
                          suffix={units.length > 1 ? undefined : unitMany(i.unit)}
                          placeholder="0"
                          invalid={l.text.trim() !== "" && l.quantity === null}
                          className={units.length > 1 ? "w-28" : "w-40"}
                        />
                        {units.length > 1 && (
                          <div role="radiogroup" aria-label={`Medida de ${i.name}`} className="flex gap-1 rounded-control bg-secondary p-1">
                            {units.map((u) => (
                              <button
                                key={u}
                                type="button"
                                role="radio"
                                aria-checked={l.unit === u}
                                aria-label={unitMany(u)}
                                onClick={() => patch(i.id, { unit: u })}
                                className={cn(posPressable, "min-h-10 min-w-11 rounded-control px-2 text-body-sm font-semibold", l.unit === u ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}
                              >
                                {unitShort(u)}
                              </button>
                            ))}
                          </div>
                        )}
                        <div role="group" aria-label="Cantidades rápidas" className="flex gap-1.5">
                          {quickAmounts(l.unit).map((q) => (
                            <button
                              key={q}
                              type="button"
                              aria-pressed={l.quantity === q}
                              onClick={() => patch(i.id, { text: quantityToText(q) })}
                              className={cn(
                                posPressable,
                                "min-h-11 min-w-11 rounded-control border px-2 text-body font-semibold tabular-nums",
                                l.quantity === q ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:border-border-strong"
                              )}
                            >
                              {formatNumber(q)}
                            </button>
                          ))}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <section aria-label="Agregar insumo" className="flex flex-col gap-3 rounded-card border border-dashed border-border-strong p-3">
              {ingredients.length > 10 && (
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
                  <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar insumo" aria-label="Buscar insumo" className="h-12 bg-card pl-12 text-body" />
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {options.slice(0, 8).map((i) => (
                  <button
                    key={i.id}
                    type="button"
                    onClick={() => add(i.id, i.unit)}
                    className={cn(posPressable, "flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-body-sm font-semibold hover:border-border-strong")}
                  >
                    <Plus className="size-4" aria-hidden /> {i.name}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setCreating(true)}
                  className={cn(posPressable, "flex min-h-11 items-center gap-1.5 rounded-full px-3 text-body-sm font-semibold text-primary hover:underline")}
                >
                  <Plus className="size-4" aria-hidden /> Insumo nuevo
                </button>
              </div>
            </section>
          </>
        )}

        {tracks === "yes" && lines.length > 0 && !incomplete && (
          <p className={cn("rounded-card border px-4 py-3 text-body-sm", toneSoft[costUnknown ? "attention" : margin !== null && margin < 30 ? "money-out" : "money-in"])}>
            {costUnknown ? (
              "Todavía falta el costo de algún insumo: se completa con la próxima compra."
            ) : (
              <>
                Cuesta <strong className="tabular-nums">{formatPrice(cost)}</strong> y te quedan{" "}
                <strong className="tabular-nums">{formatPrice(recipe.price - cost)}</strong>
                {margin !== null && ` (${Math.round(margin)}% del precio)`}.
              </>
            )}
          </p>
        )}
      </div>

      <div className="border-t border-border bg-card px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {(error || missing) && (
          <p role={error ? "alert" : "status"} className={cn("pb-2.5 text-center text-body-sm font-medium", error ? "text-money-out-soft-foreground" : "text-attention-soft-foreground")}>
            {error ?? missing}
          </p>
        )}
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="h-14 px-5 text-body font-semibold" onClick={onCancel} disabled={pending}>
            {progress ? "Salir" : "Cancelar"}
          </Button>
          <Button type="button" className="h-14 flex-1 text-lead font-semibold" onClick={save} disabled={!!missing || pending}>
            {pending && <Loader2 className="animate-spin" aria-hidden />}
            {last ? "Guardar" : "Guardar y seguir"}
          </Button>
        </div>
      </div>

      <IngredientFormDialog
        restaurantId={restaurantId}
        open={creating}
        onOpenChange={setCreating}
        draftName={query.trim()}
        onSaved={onIngredientCreated}
      />
    </>
  );
}

function quickAmounts(unit: IngredientUnit): number[] {
  if (unit === "unit") return [0.125, 0.25, 0.5, 1];
  if (unit === "g" || unit === "ml") return [100, 200, 250, 500];
  if (unit === "oz") return [4, 6, 8, 12];
  return [0.25, 0.5, 0.75, 1];
}
