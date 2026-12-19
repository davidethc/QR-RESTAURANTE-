"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Boxes, Check, CircleCheck, Pencil, Plus, Rocket } from "lucide-react";
import { ChipGroup } from "@/components/shared/chip-group";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StepIndicator } from "@/components/shared/step-indicator";
import { posPressable, toneSoft } from "@/components/shared/pos-tone";
import { addIngredients, setInitialStock, setInventorySettings } from "@/lib/actions/inventory";
import { byCategory, formatQuantity, MAIN_UNITS, parseQuantity, quantityToText, stockValue, unitMany, unitOne } from "@/lib/inventory";
import { suggestIngredients } from "@/lib/inventory-suggest";
import { notify } from "@/lib/notifications";
import { cn, formatPrice, normalizeText } from "@/lib/utils";
import type { Ingredient, IngredientCategory, IngredientUnit, Inventory, Recipe } from "@/types/inventory";
import { AmountInput } from "./amount-input";
import { IngredientFormDialog } from "./ingredient-form-dialog";
import { IngredientIcon } from "./ingredient-icon";
import { InventoryTabs } from "./inventory-tabs";
import { RecipeResolver, recipeTitle } from "./recipe-resolver";
import { ToggleRow } from "./settings-dialog";
import { WizardFooter, WizardStep } from "./wizard";

type Step = "ingredients" | "stock" | "recipes" | "activate";
const STEPS = [
  { id: "ingredients", label: "Insumos" },
  { id: "stock", label: "Cuánto hay" },
  { id: "recipes", label: "Recetas" },
  { id: "activate", label: "Activar" },
];

type StockValues = { quantity: string; cost: string; min: string };
type StockDraft = Record<string, StockValues>;
type Candidate = { name: string; unit: IngredientUnit; category: IngredientCategory; variantId?: string; dishes: string[] };

/**
 * Arranque del inventario, una sola vez y en orden: qué insumos llevas, cuánto
 * hay, qué gasta cada plato y activar. Cada paso se guarda al continuar, así
 * que se puede dejar a medias y seguir otro día donde se quedó.
 */
export function SetupWizard({
  restaurantId,
  inventory,
  recipes,
}: {
  restaurantId: string;
  inventory: Inventory;
  recipes: Recipe[];
}) {
  const router = useRouter();
  const { ingredients } = inventory;
  const pendingStock = ingredients.filter((i) => !i.initialized).length;
  const pendingRecipes = recipes.filter((r) => r.tracks === null).length;
  const [step, setStep] = useState<Step>(() =>
    ingredients.length === 0 ? "ingredients" : pendingStock > 0 ? "stock" : pendingRecipes > 0 ? "recipes" : "activate"
  );
  const [refreshing, startRefresh] = useTransition();
  /** Lo escrito en el paso 2 se conserva al ir y volver entre pasos. */
  const [stockDraft, setStockDraft] = useState<StockDraft>({});

  /** Pide los datos nuevos y cambia de paso cuando ya llegaron. */
  const advance = (next: Step) =>
    startRefresh(() => {
      router.refresh();
      setStep(next);
    });

  const shared = { restaurantId, refreshing };

  return (
    <main data-caja className="flex min-h-[calc(100dvh-3.5rem)] flex-col bg-background">
      <section aria-label="Empezar el inventario" className="border-b border-border bg-card px-4 pt-3 pb-2 md:px-6">
        <div className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
            <Boxes className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h1 className="text-body font-semibold leading-tight text-foreground">Empezar el inventario</h1>
            <p className="text-meta text-muted-foreground">Se hace una sola vez. Lo que guardas no se pierde si sales.</p>
          </div>
        </div>
        <StepIndicator className="mt-1" steps={STEPS} current={step} onStepClick={(id) => setStep(id as Step)} />
      </section>
      <div className="px-4 pt-4 md:px-6">
        <InventoryTabs active="stock" started={false} />
      </div>

      {step === "ingredients" && <IngredientsStep {...shared} ingredients={ingredients} recipes={recipes} onNext={() => advance("stock")} />}
      {step === "stock" && (
        <StockStep {...shared} ingredients={ingredients} draft={stockDraft} setDraft={setStockDraft} onBack={() => setStep("ingredients")} onNext={() => advance("recipes")} />
      )}
      {step === "recipes" && (
        <>
          <Body>
            <WizardStep id="recipes" title="¿Qué gasta cada plato?" hint="Así el sistema descuenta solo cuando se vende. Lo que no lleva cuenta queda como «no descuenta».">
              <Progress done={recipes.length - pendingRecipes} total={recipes.length} />
              {pendingRecipes === 0 ? (
                <p className={cn("flex items-center gap-2 rounded-card border px-4 py-3 text-body", toneSoft["money-in"])}>
                  <CircleCheck className="size-5 shrink-0" aria-hidden /> Todos los platos están resueltos. Puedes cambiarlos después en Recetas.
                </p>
              ) : (
                <RecipeResolver restaurantId={restaurantId} recipes={recipes} ingredients={ingredients} />
              )}
            </WizardStep>
          </Body>
          <Footer
            onBack={() => setStep("stock")}
            label="Continuar"
            onNext={() => setStep("activate")}
            pending={refreshing}
            missing={pendingRecipes > 0 ? (pendingRecipes === 1 ? "Falta 1 plato" : `Faltan ${pendingRecipes} platos`) : null}
          />
        </>
      )}
      {step === "activate" && <ActivateStep {...shared} ingredients={ingredients} recipes={recipes} onBack={() => setStep("recipes")} />}
    </main>
  );
}

function Body({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-5 md:px-6">{children}</div>;
}

function Footer(props: React.ComponentProps<typeof WizardFooter>) {
  return (
    <div className="sticky bottom-0 z-10">
      <WizardFooter {...props} className="shadow-[0_-4px_16px_rgb(0_0_0/0.06)] [&>div]:mx-auto [&>div]:max-w-5xl" />
    </div>
  );
}

function Progress({ done, total }: { done: number; total: number }) {
  return (
    <div>
      <p className="mb-1.5 text-body-sm font-semibold tabular-nums text-foreground">
        {done} de {total} platos listos
      </p>
      <div role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="Platos listos" className="h-2.5 overflow-hidden rounded-full bg-secondary">
        <div className="h-full origin-left rounded-full bg-money-in transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: `scaleX(${total ? done / total : 0})` }} />
      </div>
    </div>
  );
}

// ── Paso 1: qué insumos ────────────────────────────────────────────────────

function IngredientsStep({
  restaurantId,
  refreshing,
  ingredients,
  recipes,
  onNext,
}: {
  restaurantId: string;
  refreshing: boolean;
  ingredients: Ingredient[];
  recipes: Recipe[];
  onNext: () => void;
}) {
  const router = useRouter();
  const suggestions = useMemo<Candidate[]>(() => {
    const have = new Set(ingredients.map((i) => normalizeText(i.name)));
    return suggestIngredients(recipes).filter((s) => !have.has(normalizeText(s.name)));
  }, [ingredients, recipes]);

  const [extra, setExtra] = useState<Candidate[]>([]);
  // La primera vez van todos marcados; si ya hay insumos, se eligen a mano.
  const [off, setOff] = useState<ReadonlySet<string>>(() => new Set(ingredients.length > 0 ? suggestions.map((s) => s.name) : []));
  const [units, setUnits] = useState<Record<string, IngredientUnit>>({});
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<Ingredient | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const all = [...suggestions, ...extra];
  const chosen = all.filter((c) => !off.has(c.name));

  function toggle(name: string) {
    setOff((prev) => {
      const next = new Set(prev);
      if (!next.delete(name)) next.add(name);
      return next;
    });
  }

  function addDraft(e: React.FormEvent) {
    e.preventDefault();
    const name = draft.trim().replace(/\s+/g, " ");
    if (name.length < 2) return;
    const key = normalizeText(name);
    const existing = all.find((c) => normalizeText(c.name) === key);
    if (existing) setOff((prev) => new Set([...prev].filter((n) => n !== existing.name)));
    else if (ingredients.some((i) => normalizeText(i.name) === key)) notify.error("Ese insumo ya está en tu lista.");
    else setExtra((prev) => [...prev, { name, unit: "unit", category: "otros", dishes: [] }]);
    setDraft("");
  }

  async function next() {
    if (chosen.length === 0) return onNext();
    setPending(true);
    setError(null);
    const r = await addIngredients({
      restaurantId,
      items: chosen.map((c) => ({ name: c.name, unit: units[c.name] ?? c.unit, category: c.category, variantId: c.variantId })),
    });
    setPending(false);
    if (!r.ok) return setError(r.error);
    onNext();
  }

  return (
    <>
      <Body>
        <WizardStep
          id="ingredients"
          title="¿De qué quieres llevar la cuenta?"
          hint="Leímos tu carta y proponemos lo que más cuesta y lo que se acaba. Quita lo que no, y revisa en qué lo compras."
        >
          {ingredients.length > 0 && (
            <div>
              <h3 className="mb-2 text-body-sm font-semibold text-muted-foreground">Ya en tu lista ({ingredients.length})</h3>
              <ul className="flex flex-wrap gap-2">
                {ingredients.map((i) => (
                  <li key={i.id}>
                    <button
                      type="button"
                      onClick={() => setEditing(i)}
                      className={cn(posPressable, "flex min-h-11 items-center gap-2 rounded-full border px-4 text-body-sm font-semibold", toneSoft["money-in"])}
                    >
                      <Check className="size-4" strokeWidth={3} aria-hidden /> {i.name}
                      <Pencil className="size-3.5 opacity-70" aria-label="Editar" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {all.length > 0 && (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {all.map((c) => {
                const on = !off.has(c.name);
                return (
                  <li key={c.name} className={cn("flex flex-col rounded-card border-2 bg-card transition-colors", on ? "border-foreground" : "border-border")}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => toggle(c.name)}
                      className={cn(posPressable, "flex min-h-16 items-center gap-3 rounded-card px-3 py-2.5 text-left active:scale-100")}
                    >
                      <IngredientIcon category={c.category} className={cn(!on && "opacity-50")} />
                      <span className="min-w-0 flex-1">
                        <span className={cn("block truncate text-body font-semibold", on ? "text-foreground" : "text-muted-foreground")}>{c.name}</span>
                        <span className="block truncate text-meta text-muted-foreground">
                          {c.variantId ? "Se vende tal cual" : c.dishes.length === 0 ? "Agregado por ti" : c.dishes.length === 1 ? `En ${c.dishes[0]}` : `En ${c.dishes.length} platos`}
                        </span>
                      </span>
                      <span
                        aria-hidden
                        className={cn("flex size-7 shrink-0 items-center justify-center rounded-full border-2", on ? "border-foreground bg-foreground text-background" : "border-border text-transparent")}
                      >
                        <Check className="size-4" strokeWidth={3} />
                      </span>
                    </button>
                    {on && !c.variantId && (
                      <div className="border-t border-border px-3 py-2.5">
                        <ChipGroup
                          size="sm"
                          label={`En qué compras ${c.name}`}
                          value={units[c.name] ?? c.unit}
                          onChange={(u) => setUnits((prev) => ({ ...prev, [c.name]: u }))}
                          options={MAIN_UNITS.map((u) => ({ value: u, label: unitOne(u) }))}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <form onSubmit={addDraft} className="flex flex-col gap-2 rounded-card border border-dashed border-border-strong p-3 sm:flex-row sm:items-center sm:p-4">
            <label htmlFor="setup-add" className="text-body-sm font-semibold text-foreground sm:mr-2">¿Falta algo?</label>
            <Input id="setup-add" autoComplete="off" maxLength={60} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ej: Chorizo" className="h-12 flex-1 bg-card text-body" />
            <Button type="submit" variant="outline" className="h-12 px-5 font-semibold" disabled={draft.trim().length < 2}>
              <Plus aria-hidden /> Agregar
            </Button>
          </form>
        </WizardStep>
      </Body>
      <Footer
        label={chosen.length > 0 ? `Guardar ${chosen.length} y seguir` : "Continuar"}
        onNext={() => void next()}
        pending={pending || refreshing}
        error={error}
        missing={ingredients.length === 0 && chosen.length === 0 ? "Elige al menos un insumo" : null}
      />
      <IngredientFormDialog
        restaurantId={restaurantId}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        ingredient={editing}
        onSaved={() => router.refresh()}
      />
    </>
  );
}

// ── Paso 2: cuánto hay ─────────────────────────────────────────────────────

function StockStep({
  restaurantId,
  refreshing,
  ingredients,
  draft,
  setDraft,
  onBack,
  onNext,
}: {
  restaurantId: string;
  refreshing: boolean;
  ingredients: Ingredient[];
  draft: StockDraft;
  setDraft: React.Dispatch<React.SetStateAction<StockDraft>>;
  onBack: () => void;
  onNext: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rows = byCategory(ingredients).map((i) => {
    const v = draft[i.id] ?? savedValues(i);
    const quantity = parseQuantity(v.quantity);
    const cost = v.cost.trim() === "" ? 0 : parseQuantity(v.cost);
    const min = v.min.trim() === "" ? 0 : parseQuantity(v.min);
    return { ingredient: i, v, quantity, cost, min, done: quantity !== null && cost !== null && min !== null };
  });
  const done = rows.filter((r) => r.done).length;
  const firstMissing = rows.find((r) => !r.done);
  const withoutCost = rows.filter((r) => r.done && r.cost === 0).length;

  async function next() {
    setPending(true);
    setError(null);
    const r = await setInitialStock({
      restaurantId,
      items: rows.map((x) => ({ ingredientId: x.ingredient.id, quantity: x.quantity ?? 0, unitCost: x.cost ?? 0, minStock: x.min ?? 0 })),
    });
    setPending(false);
    if (!r.ok) return setError(r.error);
    onNext();
  }

  const set = (i: Ingredient, change: Partial<StockValues>) =>
    setDraft((all) => ({ ...all, [i.id]: { ...(all[i.id] ?? savedValues(i)), ...change } }));

  return (
    <>
      <Body>
        <WizardStep id="stock" title="¿Cuánto hay hoy?" hint="Cuenta lo que tienes en la cocina y la refrigeradora. Si no queda nada, escribe 0.">
          <ul className="flex flex-col gap-3">
            {rows.map(({ ingredient: i, v, quantity, cost, min, done: ok }) => (
              <li
                key={i.id}
                className={cn(
                  "grid grid-cols-2 items-end gap-3 rounded-card border bg-card p-3 shadow-sm sm:p-4 md:grid-cols-[minmax(0,1.3fr)_repeat(3,minmax(0,1fr))]",
                  ok ? "border-money-in-border" : "border-border"
                )}
              >
                <div className="flex items-center gap-3 max-md:col-span-2 md:h-12">
                  <IngredientIcon category={i.category} tone={ok ? "money-in" : "neutral"} />
                  <p className="min-w-0 truncate text-body font-semibold text-foreground">{i.name}</p>
                </div>
                <Labeled id={`s-${i.id}`} label="¿Cuánto hay?" className="max-md:col-span-2">
                  <AmountInput id={`s-${i.id}`} value={v.quantity} onChange={(quantity) => set(i, { quantity })} suffix={unitMany(i.unit)} placeholder="0" invalid={v.quantity.trim() !== "" && quantity === null} />
                </Labeled>
                <Labeled id={`c-${i.id}`} label={`Costo de cada ${unitOne(i.unit)}`}>
                  <AmountInput id={`c-${i.id}`} value={v.cost} onChange={(c) => set(i, { cost: c })} prefix="$" placeholder="Si lo sabes" invalid={cost === null} />
                </Labeled>
                <Labeled id={`m-${i.id}`} label="Avisar cuando queden">
                  <AmountInput id={`m-${i.id}`} value={v.min} onChange={(m) => set(i, { min: m })} suffix={unitMany(i.unit)} placeholder="Opcional" invalid={min === null} />
                </Labeled>
              </li>
            ))}
          </ul>
          {withoutCost > 0 && (
            <p className="text-body-sm text-muted-foreground">
              {withoutCost === 1 ? "A 1 insumo le falta el costo" : `A ${withoutCost} insumos les falta el costo`}. Puedes seguir: se llena con la primera compra, y hasta entonces no se calcula la ganancia de esos platos.
            </p>
          )}
        </WizardStep>
      </Body>
      <Footer
        onBack={onBack}
        label="Guardar y seguir"
        onNext={() => void next()}
        pending={pending || refreshing}
        error={error}
        missing={firstMissing ? `Llevas ${done} de ${rows.length}. Falta ${firstMissing.ingredient.name}` : null}
      />
    </>
  );
}

function savedValues(i: Ingredient): StockValues {
  return {
    quantity: i.initialized ? quantityToText(i.stock_qty) : "",
    cost: i.avg_cost > 0 ? quantityToText(i.avg_cost) : "",
    min: i.min_stock > 0 ? quantityToText(i.min_stock) : "",
  };
}

function Labeled({ id, label, className, children }: { id: string; label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-body-sm font-medium text-foreground">{label}</label>
      {children}
    </div>
  );
}

// ── Paso 4: activar ────────────────────────────────────────────────────────

function ActivateStep({
  restaurantId,
  refreshing,
  ingredients,
  recipes,
  onBack,
}: {
  restaurantId: string;
  refreshing: boolean;
  ingredients: Ingredient[];
  recipes: Recipe[];
  onBack: () => void;
}) {
  const router = useRouter();
  const [auto, setAuto] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const stock = new Map(ingredients.map((i) => [i.id, i]));
  // Un insumo creado desde las recetas puede no tener todavía su cantidad.
  const withoutStock = ingredients.find((i) => !i.initialized);
  const tracked = recipes.filter((r) => r.tracks);
  // Misma regla que la base: no alcanza para una porción.
  const soldOut = tracked.filter((r) => r.items.some((i) => (stock.get(i.ingredient_id)?.stock_qty ?? 0) < Math.round(i.stock_quantity * 10000) / 10000));

  async function activate() {
    setPending(true);
    setError(null);
    const r = await setInventorySettings({ restaurantId, enabled: true, autoSoldOut: auto });
    if (!r.ok) {
      setPending(false);
      return setError(r.error);
    }
    notify.success("Inventario activo");
    startTransition(() => router.refresh());
  }

  return (
    <>
      <Body>
        <WizardStep id="activate" title="Todo listo para activar" hint="Desde ahora, cada pedido que va a cocina descuenta sus insumos. Si se cancela, vuelven.">
          <dl className="grid gap-px overflow-hidden rounded-card border border-border bg-border sm:grid-cols-3">
            <Summary label="Insumos" value={String(ingredients.length)} detail={`Valen ${formatPrice(stockValue(ingredients))}`} />
            <Summary label="Platos que descuentan" value={String(tracked.length)} detail={`${recipes.length - tracked.length} no descuentan`} />
            {stockValue(ingredients) > 0 ? (
              <Summary label="Lo que más vale" value={topName(ingredients)} detail={topDetail(ingredients)} />
            ) : (
              <Summary label="Costos" value="Aún sin costos" detail="Se llenan solos con cada compra" />
            )}
          </dl>
          <ToggleRow
            id="setup-auto"
            title="Marcar agotado solo"
            description="Si un insumo no alcanza para una porción, el plato sale agotado y nadie lo puede pedir. Vuelve al registrar la compra."
            checked={auto}
            onChange={setAuto}
          />
          {auto && soldOut.length > 0 && (
            <div className={cn("rounded-card border px-4 py-3 text-body-sm", toneSoft.attention)}>
              <p className="font-semibold">Al activar, {soldOut.length === 1 ? "este plato sale agotado" : `estos ${soldOut.length} platos salen agotados`} porque no hay insumos:</p>
              <p className="mt-1">{soldOut.map(recipeTitle).join(", ")}.</p>
            </div>
          )}
        </WizardStep>
      </Body>
      <Footer onBack={onBack} label="Activar inventario" icon={Rocket} tone="money-in" onNext={() => void activate()} pending={pending || refreshing} error={error} missing={withoutStock ? `Falta decir cuánto hay de ${withoutStock.name} (paso 2)` : null} />
    </>
  );
}

const byValue = (ingredients: Ingredient[]) => [...ingredients].sort((a, b) => b.stock_qty * b.avg_cost - a.stock_qty * a.avg_cost)[0];
const topName = (ingredients: Ingredient[]) => byValue(ingredients)?.name ?? "—";
function topDetail(ingredients: Ingredient[]): string {
  const top = byValue(ingredients);
  return top ? `${formatQuantity(top.stock_qty, top.unit)}, ${formatPrice(top.stock_qty * top.avg_cost)}` : "";
}

function Summary({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="bg-card px-4 py-3">
      <dt className="text-body-sm text-muted-foreground">{label}</dt>
      <dd className="truncate text-title-sm font-semibold text-foreground">{value}</dd>
      <dd className="text-meta text-muted-foreground">{detail}</dd>
    </div>
  );
}
