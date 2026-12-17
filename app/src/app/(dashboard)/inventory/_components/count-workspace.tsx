"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, CircleCheck, ClipboardCheck, History, ListChecks, TriangleAlert, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChoiceCards, type ChoiceOption } from "@/components/shared/choice-card";
import { EmptyState } from "@/components/shared/empty-state";
import { StepIndicator } from "@/components/shared/step-indicator";
import { toneSoft, toneText } from "@/components/shared/pos-tone";
import { postInventoryCount } from "@/lib/actions/inventory";
import { formatClock, formatShortDate } from "@/lib/customers";
import { byCategory, CATEGORY_LABEL, formatNumber, formatQuantity, INGREDIENT_CATEGORIES, parseQuantity, stockLevel, unitMany } from "@/lib/inventory";
import { notify } from "@/lib/notifications";
import { newRequestId } from "@/lib/request-id";
import { cn, formatPrice } from "@/lib/utils";
import type { Ingredient, IngredientCategory, InventoryCount } from "@/types/inventory";
import { TodaySection } from "../../today/_components/today-blocks";
import { AmountInput } from "./amount-input";
import { CATEGORY_ICON, IngredientIcon } from "./ingredient-icon";
import { InventoryLive } from "./inventory-live";
import { InventoryTabs } from "./inventory-tabs";
import { WizardFooter, WizardStep } from "./wizard";

type Step = "choose" | "count" | "review";
type Scope = "all" | "low" | IngredientCategory;
const STEPS = [
  { id: "choose", label: "Qué contar" },
  { id: "count", label: "Contar" },
  { id: "review", label: "Revisar" },
];

/**
 * `seen` es el stock del sistema cuando se escribió ese número: la base aplica
 * la diferencia, así una venta que entra mientras se cuenta no se pierde.
 */
type Draft = { key: string; ids: string[]; values: Record<string, { text: string; seen: number }> };

/** Conteo a ciegas: se escribe lo que hay y al final se ve la diferencia. */
export function CountWorkspace({
  restaurantId,
  timeZone,
  ingredients,
  counts,
}: {
  restaurantId: string;
  timeZone: string;
  ingredients: Ingredient[];
  counts: InventoryCount[];
}) {
  const router = useRouter();
  const storageKey = `inventario-conteo:${restaurantId}`;
  const [step, setStep] = useState<Step>("choose");
  const [scope, setScope] = useState<Scope | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saved, setSaved] = useState<Draft | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Un conteo a medias (se apagó el teléfono, entró un pedido) se puede retomar.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage solo existe en el navegador
    setSaved(readDraft(storageKey));
  }, [storageKey]);
  useEffect(() => {
    if (draft) writeDraft(storageKey, draft);
  }, [draft, storageKey]);

  const byId = useMemo(() => new Map(ingredients.map((i) => [i.id, i])), [ingredients]);
  const low = ingredients.filter((i) => stockLevel(i) !== "ok");
  const inScope = (s: Scope) => (s === "all" ? ingredients : s === "low" ? low : ingredients.filter((i) => i.category === s));

  const options: ChoiceOption<Scope>[] = [
    { value: "all", title: "Todo", description: `${ingredients.length} insumos`, icon: ListChecks, tone: "info" },
    ...(low.length > 0 ? [{ value: "low" as Scope, title: "Lo que queda poco", description: countLabel(low.length), icon: TriangleAlert, tone: "attention" as const }] : []),
    ...INGREDIENT_CATEGORIES.flatMap((c) => {
      const n = ingredients.filter((i) => i.category === c.value).length;
      return n > 0 && n < ingredients.length ? [{ value: c.value as Scope, title: CATEGORY_LABEL[c.value], description: countLabel(n), icon: CATEGORY_ICON[c.value] }] : [];
    }),
  ];

  const rows = (draft?.ids ?? []).flatMap((id) => {
    const ingredient = byId.get(id);
    if (!ingredient) return [];
    const entry = draft?.values[id];
    const counted = entry ? parseQuantity(entry.text) : null;
    return [{ ingredient, text: entry?.text ?? "", seen: entry?.seen ?? ingredient.stock_qty, counted }];
  });
  const done = rows.filter((r) => r.counted !== null).length;
  const firstMissing = rows.find((r) => r.counted === null);
  const differences = rows
    .map((r) => ({ ...r, diff: Math.round(((r.counted ?? 0) - r.seen) * 10000) / 10000 }))
    .filter((r) => r.diff !== 0)
    .map((r) => ({ ...r, value: r.diff * r.ingredient.avg_cost }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const total = differences.reduce((s, d) => s + d.value, 0);

  function discard() {
    clearDraft(storageKey);
    setDraft(null);
    setSaved(null);
    setScope(null);
    setStep("choose");
  }

  async function save() {
    if (!draft || pending) return;
    setPending(true);
    setError(null);
    const r = await postInventoryCount({
      restaurantId,
      items: rows.map((x) => ({ ingredientId: x.ingredient.id, seen: x.seen, counted: x.counted ?? 0 })),
      idempotencyKey: draft.key,
    });
    setPending(false);
    if (!r.ok) return setError(r.error);
    notify.success(`Conteo ${r.data.number} guardado`);
    discard();
    router.refresh();
  }

  return (
    <main data-caja className="flex min-h-[calc(100dvh-3.5rem)] flex-col bg-background">
      <InventoryLive delayMs={400} />
      <section aria-label="Conteo" className="border-b border-border bg-card px-4 pt-3 pb-2 md:px-6">
        <div className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-info text-info-foreground">
            <ClipboardCheck className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h1 className="text-body font-semibold leading-tight text-foreground">Conteo</h1>
            <p className="text-meta text-muted-foreground">Pone el sistema igual a lo que de verdad hay.</p>
          </div>
        </div>
        <StepIndicator className="mt-1" steps={STEPS} current={step} onStepClick={(id) => setStep(id as Step)} />
      </section>

      <div className="px-4 pt-4 md:px-6">
        <InventoryTabs active="conteo" />
      </div>

      <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-5 md:px-6">
        {step === "choose" && (
          <WizardStep id="choose" title="¿Qué vas a contar?" hint="Puedes contar solo una parte: lo demás no cambia.">
            {saved && !draft && (
              <div className={cn("flex flex-wrap items-center gap-3 rounded-card border px-4 py-3", toneSoft.info)}>
                <Undo2 className="size-5 shrink-0" aria-hidden />
                <p className="min-w-0 flex-1 basis-56 text-body-sm">Tienes un conteo a medias, con {countLabel(Object.keys(saved.values).length)} ya escritos.</p>
                <Button
                  className="h-11 px-4 font-semibold"
                  onClick={() => {
                    setDraft(saved);
                    setSaved(null);
                    setStep("count");
                    router.refresh();
                  }}
                >
                  Seguir
                </Button>
                <Button variant="ghost" className="h-11 px-3" onClick={discard}>Descartar</Button>
              </div>
            )}
            {ingredients.length === 0 ? (
              <EmptyState icon={ClipboardCheck} title="No hay insumos que contar" description="Agrégalos en Stock." />
            ) : (
              <ChoiceCards label="Qué contar" size="md" value={scope} onChange={setScope} options={options} />
            )}
          </WizardStep>
        )}

        {step === "count" && draft && (
          <WizardStep id="count" title="Escribe lo que hay de verdad" hint="Cuenta en la cocina y la refrigeradora. La diferencia con el sistema sale al final.">
            <ul className="grid gap-3 md:grid-cols-2">
              {rows.map((r) => (
                <li
                  key={r.ingredient.id}
                  className={cn("flex flex-wrap items-center gap-3 rounded-card border bg-card p-3 shadow-sm", r.counted !== null ? "border-money-in-border" : "border-border")}
                >
                  <IngredientIcon category={r.ingredient.category} tone={r.counted !== null ? "money-in" : "neutral"} />
                  <label htmlFor={`count-${r.ingredient.id}`} className="min-w-0 flex-1 basis-28 text-body font-semibold text-foreground">
                    {r.ingredient.name}
                  </label>
                  <AmountInput
                    id={`count-${r.ingredient.id}`}
                    value={r.text}
                    onChange={(text) =>
                      setDraft((d) => d && { ...d, values: { ...d.values, [r.ingredient.id]: { text, seen: r.ingredient.stock_qty } } })
                    }
                    suffix={unitMany(r.ingredient.unit)}
                    placeholder="0"
                    invalid={r.text.trim() !== "" && r.counted === null}
                    className="w-40 max-sm:flex-1"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11 text-muted-foreground"
                    aria-label={`No contar ${r.ingredient.name}`}
                    title="No contar"
                    onClick={() =>
                      setDraft((d) => {
                        if (!d) return d;
                        const values = { ...d.values };
                        delete values[r.ingredient.id];
                        return { ...d, ids: d.ids.filter((id) => id !== r.ingredient.id), values };
                      })
                    }
                  >
                    <X aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          </WizardStep>
        )}

        {step === "review" && draft && (
          <WizardStep id="review" title={differences.length === 0 ? "Todo cuadra" : differences.length === 1 ? "Hay 1 diferencia" : `Hay ${differences.length} diferencias`}>
            {differences.length === 0 ? (
              <p className={cn("flex items-center gap-2 rounded-card border px-4 py-3 text-body", toneSoft["money-in"])}>
                <CircleCheck className="size-5 shrink-0" aria-hidden /> Lo que contaste es igual a lo que dice el sistema. Guárdalo para que quede anotado.
              </p>
            ) : (
              <>
                <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-card shadow-sm">
                  {differences.map((d) => (
                    <li key={d.ingredient.id} className="flex items-center gap-3 px-4 py-3">
                      <IngredientIcon category={d.ingredient.category} tone={d.diff < 0 ? "money-out" : "money-in"} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-body font-semibold text-foreground">{d.ingredient.name}</p>
                        <p className="text-meta tabular-nums text-muted-foreground">
                          El sistema decía {formatNumber(d.seen)}, contaste {formatNumber(d.counted ?? 0)}
                        </p>
                      </div>
                      <div className="text-right tabular-nums">
                        <p className={cn("text-body font-semibold", toneText[d.diff < 0 ? "money-out" : "money-in"])}>
                          {d.diff < 0 ? "Faltan" : "Sobran"} {formatQuantity(Math.abs(d.diff), d.ingredient.unit, "short")}
                        </p>
                        {d.ingredient.avg_cost > 0 && <p className="text-meta text-muted-foreground">{formatPrice(Math.abs(d.value))}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
                {Math.abs(total) >= 0.005 && (
                  <p className={cn("flex items-baseline justify-between rounded-card border px-4 py-3", toneSoft[total < 0 ? "money-out" : "money-in"])}>
                    <span className="text-body font-semibold">{total < 0 ? "Falta en total" : "Sobra en total"}</span>
                    <span className="text-title font-semibold tabular-nums">{formatPrice(Math.abs(total))}</span>
                  </p>
                )}
                <p className="text-body-sm text-muted-foreground">
                  Si un número no te suena, vuelve y cuéntalo otra vez. Al guardar, el sistema queda con lo que contaste{total < 0 && " y el faltante se resta de la ganancia"}.
                </p>
              </>
            )}
            {error && <p role="alert" className={cn("rounded-card border px-4 py-3 text-body-sm", toneSoft["money-out"])}>{error}</p>}
          </WizardStep>
        )}
      </div>

      {(step !== "choose" || ingredients.length > 0) && (
        <div className="sticky bottom-0 z-10">
          <WizardFooter
            className="shadow-[0_-4px_16px_rgb(0_0_0/0.06)] [&>div]:mx-auto [&>div]:max-w-5xl"
            onBack={step === "choose" ? undefined : () => setStep(step === "review" ? "count" : "choose")}
            label={step === "choose" ? "Empezar a contar" : step === "count" ? "Ver diferencias" : "Guardar conteo"}
            icon={step === "review" ? CircleCheck : undefined}
            tone={step === "review" ? "money-in" : "neutral"}
            pending={pending}
            missing={
              step === "choose"
                ? scope ? null : "Elige qué vas a contar"
                : step === "count"
                  ? rows.length === 0
                    ? "Vuelve y elige qué contar"
                    : firstMissing
                      ? `Llevas ${done} de ${rows.length}. Falta ${firstMissing.ingredient.name}`
                      : null
                  : null
            }
            onNext={() => {
              if (step === "choose" && scope) {
                const ids = byCategory(inScope(scope)).map((i) => i.id);
                // Volver y elegir de nuevo conserva lo que ya se escribió.
                setDraft((d) => ({ key: d?.key ?? newRequestId(), ids, values: Object.fromEntries(Object.entries(d?.values ?? {}).filter(([id]) => ids.includes(id))) }));
                setSaved(null);
                setStep("count");
                router.refresh();
              } else if (step === "count") setStep("review");
              else void save();
            }}
          />
        </div>
      )}

      {step === "choose" && counts.length > 0 && (
        <div className="mx-auto w-full max-w-5xl px-4 py-6 md:px-6">
          <TodaySection id="count-history" title="Conteos anteriores" icon={History}>
            <ul className="divide-y divide-border">
              {counts.map((c) => (
                <li key={c.id}>
                  <details className="group">
                    <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-2.5 hover:bg-muted/60 [&::-webkit-details-marker]:hidden">
                      <span className="min-w-0 flex-1">
                        <span className="block text-body font-semibold text-foreground">
                          Conteo {c.number} · {formatShortDate(c.created_at, timeZone)}
                        </span>
                        <span className="block truncate text-meta text-muted-foreground">
                          {countLabel(c.items_count)}, {formatClock(c.created_at, timeZone)}{c.by && ` · ${c.by}`}
                        </span>
                      </span>
                      <span className={cn("text-body-sm font-semibold tabular-nums", c.diff_value < 0 ? toneText["money-out"] : c.differences.length === 0 ? toneText["money-in"] : "text-foreground")}>
                        {c.differences.length === 0 ? "Cuadró" : c.diff_value < 0 ? `Faltó ${formatPrice(-c.diff_value)}` : c.diff_value > 0 ? `Sobró ${formatPrice(c.diff_value)}` : `${c.differences.length} cambios`}
                      </span>
                      <ChevronDown className="size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
                    </summary>
                    <ul className="flex flex-col gap-1 px-4 pb-3 text-body-sm">
                      {c.differences.length === 0 && <li className="text-muted-foreground">Todo estaba igual.</li>}
                      {c.differences.map((d) => (
                        <li key={d.name} className="flex justify-between gap-3 tabular-nums">
                          <span className="min-w-0 truncate text-foreground">{d.name}</span>
                          <span className="shrink-0 text-muted-foreground">
                            decía {formatNumber(d.expected)}, había {formatQuantity(d.counted, d.unit, "short")}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          </TodaySection>
        </div>
      )}
    </main>
  );
}

const countLabel = (n: number) => (n === 1 ? "1 insumo" : `${n} insumos`);

function readDraft(key: string): Draft | null {
  try {
    const d = JSON.parse(localStorage.getItem(key) ?? "null") as Draft | null;
    return d && typeof d.key === "string" && Array.isArray(d.ids) && d.values && Object.keys(d.values).length > 0 ? d : null;
  } catch {
    return null;
  }
}
function writeDraft(key: string, draft: Draft) {
  try {
    localStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // Sin almacenamiento (modo privado): el conteo sigue, solo no se puede retomar.
  }
}
function clearDraft(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Igual que arriba.
  }
}
