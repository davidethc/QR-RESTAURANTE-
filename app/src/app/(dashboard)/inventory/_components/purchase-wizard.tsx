"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRightLeft, Check, CircleCheck, Clock3, Loader2, Plus, Search, ShoppingBasket, Store, Trash2, TrendingDown, TrendingUp, Truck, Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChoiceCards } from "@/components/shared/choice-card";
import { posPressable, toneSoft } from "@/components/shared/pos-tone";
import { SegmentedControl } from "@/components/shared/segmented-control";
import { createPurchase, getPurchaseContext } from "@/lib/actions/inventory";
import { formatDay, formatNumber, formatQuantity, formatUnitCost, PAYMENT_LABEL, stockLevel, unitMany, unitOne } from "@/lib/inventory";
import { purchaseLine, purchaseTotal, type PurchaseLineDraft } from "@/lib/purchase-draft";
import { notify } from "@/lib/notifications";
import { newRequestId } from "@/lib/request-id";
import { cn, formatPrice, normalizeText } from "@/lib/utils";
import type { Ingredient, PurchaseContext, PurchasePayment } from "@/types/inventory";
import { AmountInput } from "./amount-input";
import { IngredientFormDialog } from "./ingredient-form-dialog";
import { IngredientIcon, LEVEL_TONE } from "./ingredient-icon";
import { SupplierFormDialog } from "./supplier-form-dialog";
import { WizardDialog, WizardDialogHeader, WizardFooter, WizardStep } from "./wizard";

type Step = "supplier" | "items" | "payment" | "confirm";
const STEPS = [
  { id: "supplier", label: "A quién" },
  { id: "items", label: "Qué llegó" },
  { id: "payment", label: "Cómo se pagó" },
  { id: "confirm", label: "Confirmar" },
];
const BACK: Record<Step, Step | null> = { supplier: null, items: "supplier", payment: "items", confirm: "payment" };

/** Compra por pasos: sube el stock, recalcula el costo y, si es en efectivo, sale de la caja. */
export function PurchaseWizard({
  restaurantId,
  open,
  onOpenChange,
  presetIds = [],
}: {
  restaurantId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Insumos ya puestos en la lista (desde "Comprar estos"). */
  presetIds?: string[];
}) {
  return (
    <WizardDialog open={open} onOpenChange={onOpenChange}>
      <PurchaseBody restaurantId={restaurantId} presetIds={presetIds} onClose={() => onOpenChange(false)} />
    </WizardDialog>
  );
}

function PurchaseBody({ restaurantId, presetIds, onClose }: { restaurantId: string; presetIds: string[]; onClose: () => void }) {
  const router = useRouter();
  const [context, setContext] = useState<PurchaseContext | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("supplier");
  /** undefined = sin elegir · null = mercado, sin proveedor. */
  const [supplierId, setSupplierId] = useState<string | null | undefined>(undefined);
  const [lines, setLines] = useState<PurchaseLineDraft[]>([]);
  const [method, setMethod] = useState<PurchasePayment | null>(null);
  const [date, setDate] = useState("");
  const [invoice, setInvoice] = useState("");
  const [key] = useState(() => newRequestId());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creatingSupplier, setCreatingSupplier] = useState(false);

  async function reload() {
    const r = await getPurchaseContext();
    if (!r.ok) {
      setLoadError(r.error);
      return null;
    }
    setLoadError(null);
    setContext(r.data);
    return r.data;
  }

  useEffect(() => {
    let alive = true;
    getPurchaseContext().then((r) => {
      if (!alive) return;
      if (!r.ok) return setLoadError(r.error);
      setContext(r.data);
      setDate(r.data.today);
      setLines(
        presetIds.flatMap((id) => {
          const ingredient = r.data.ingredients.find((i) => i.id === id);
          return ingredient ? [newLine(ingredient)] : [];
        })
      );
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir: los preset no cambian con el asistente abierto
  }, []);

  const byId = useMemo(() => new Map(context?.ingredients.map((i) => [i.id, i])), [context]);
  const parsed = lines.map((l) => ({ draft: l, ingredient: byId.get(l.ingredientId), ...purchaseLine(l, byId.get(l.ingredientId)) }));
  const total = purchaseTotal(parsed);
  const supplier = supplierId ? context?.suppliers.find((s) => s.id === supplierId) ?? null : null;
  const incomplete = parsed.find((l) => l.quantity === null || l.cost === null);

  const missing: Record<Step, string | null> = {
    supplier: supplierId === undefined ? "Elige a quién le compraste" : null,
    items:
      lines.length === 0
        ? "Agrega lo que llegó"
        : incomplete
          ? `Falta ${incomplete.quantity === null ? "cuánto llegó" : "cuánto costó"} de ${incomplete.ingredient?.name ?? "un insumo"}`
          : null,
    payment: !method ? "Elige cómo se pagó" : date === "" ? "Pon la fecha de la compra" : null,
    confirm: null,
  };

  async function save() {
    if (pending || !method || supplierId === undefined) return;
    setPending(true);
    setError(null);
    const r = await createPurchase({
      restaurantId,
      supplierId,
      items: parsed.map((l) => ({ ingredientId: l.draft.ingredientId, quantity: l.quantity ?? 0, totalCost: l.cost ?? 0 })),
      paymentMethod: method,
      purchasedOn: date,
      invoiceNumber: invoice,
      idempotencyKey: key,
    });
    setPending(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    notify.success(`Compra ${r.data.number} guardada · ${formatPrice(r.data.total)}`);
    onClose();
    router.refresh();
  }

  function next() {
    if (step === "supplier") setStep("items");
    else if (step === "items") setStep("payment");
    else if (step === "payment") setStep("confirm");
    else void save();
  }

  return (
    <>
      <WizardDialogHeader
        icon={ShoppingBasket}
        title="Registrar compra"
        description="Sube el stock y actualiza lo que cuesta cada cosa."
        steps={STEPS}
        current={step}
        onStepClick={(id) => setStep(id as Step)}
      />

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-6">
        {loadError ? (
          <div role="alert" className="flex flex-col items-start gap-3 rounded-card border border-money-out-border bg-money-out-soft p-4 text-body-sm text-money-out-soft-foreground">
            {loadError}
            <Button variant="outline" className="h-11" onClick={() => void reload().then((c) => c && date === "" && setDate(c.today))}>
              Reintentar
            </Button>
          </div>
        ) : !context ? (
          <p role="status" className="flex justify-center py-16">
            <Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Cargando" />
          </p>
        ) : step === "supplier" ? (
          <WizardStep id="supplier" title="¿A quién le compraste?">
            <div role="radiogroup" aria-label="Proveedor" className="grid gap-2 sm:grid-cols-2">
              <SupplierOption
                icon={Store}
                title="Mercado o tienda"
                detail="Sin proveedor fijo"
                selected={supplierId === null}
                onSelect={() => {
                  setSupplierId(null);
                  if (method === "credit") setMethod(null);
                }}
              />
              {context.suppliers.map((s) => (
                <SupplierOption
                  key={s.id}
                  icon={Truck}
                  title={s.name}
                  detail={s.owed > 0 ? `Le debes ${formatPrice(s.owed)}` : s.last_on ? `Última compra: ${formatDay(s.last_on)}` : "Sin compras todavía"}
                  selected={supplierId === s.id}
                  onSelect={() => setSupplierId(s.id)}
                />
              ))}
            </div>
            <Button variant="outline" className="h-12 self-start px-4 font-semibold" onClick={() => setCreatingSupplier(true)}>
              <Plus aria-hidden /> Nuevo proveedor
            </Button>
            <SupplierFormDialog
              restaurantId={restaurantId}
              open={creatingSupplier}
              onOpenChange={setCreatingSupplier}
              onSaved={(s) => {
                void reload().then(() => setSupplierId(s.id));
              }}
            />
          </WizardStep>
        ) : step === "items" ? (
          <ItemsStep restaurantId={restaurantId} context={context} parsed={parsed} total={total} setLines={setLines} reload={reload} />
        ) : step === "payment" ? (
          <WizardStep id="payment" title={`¿Cómo pagaste los ${formatPrice(total)}?`}>
            <ChoiceCards<PurchasePayment>
              label="Forma de pago"
              value={method}
              onChange={setMethod}
              options={[
                {
                  value: "cash",
                  title: "Efectivo de la caja",
                  description: context.cashOpen ? "Sale de la caja abierta y cuadra en el corte." : "La caja está cerrada. Ábrela para usar esta opción.",
                  icon: Wallet,
                  tone: "money-out",
                  disabled: !context.cashOpen,
                },
                { value: "transfer", title: "Transferencia", description: "O dinero que no salió de la caja.", icon: ArrowRightLeft, tone: "info" },
                {
                  value: "credit",
                  title: "Lo debo",
                  description: supplier ? `Queda por pagar a ${supplier.name}.` : "Vuelve al paso 1 y elige un proveedor para poder deberle.",
                  icon: Clock3,
                  tone: "attention",
                  disabled: !supplier,
                },
              ]}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="purchase-date" className="mb-1.5 block text-body-sm font-semibold">Fecha de la compra</Label>
                <Input id="purchase-date" type="date" max={context.today} value={date} onChange={(e) => setDate(e.target.value)} className="h-12 text-body" />
              </div>
              <div>
                <Label htmlFor="purchase-invoice" className="mb-1.5 block text-body-sm font-semibold">
                  N.º de factura <span className="font-normal text-muted-foreground">(opcional)</span>
                </Label>
                <Input id="purchase-invoice" autoComplete="off" maxLength={40} value={invoice} onChange={(e) => setInvoice(e.target.value)} className="h-12 text-body" />
              </div>
            </div>
          </WizardStep>
        ) : (
          <WizardStep id="confirm" title="Revisa y guarda">
            <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-card border border-border bg-border sm:grid-cols-3">
              <Cell label="Comprado a" value={supplier?.name ?? "Mercado o tienda"} />
              <Cell label="Fecha" value={formatDay(date)} />
              <Cell label="Pago" value={method ? PAYMENT_LABEL[method] : ""} />
            </dl>
            <ul className="divide-y divide-border rounded-card border border-border bg-card">
              {parsed.map((l) => (
                <li key={l.draft.ingredientId} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body font-semibold text-foreground">{l.ingredient?.name}</p>
                    {l.ingredient && l.quantity !== null && (
                      <p className="text-meta tabular-nums text-muted-foreground">
                        Había {formatNumber(l.ingredient.stock_qty)}, habrá {formatQuantity(l.ingredient.stock_qty + l.quantity, l.ingredient.unit)}
                      </p>
                    )}
                  </div>
                  <p className="text-body-sm font-semibold tabular-nums text-money-in-soft-foreground">
                    +{l.ingredient && l.quantity !== null ? formatQuantity(l.quantity, l.ingredient.unit, "short") : ""}
                  </p>
                  <p className="w-20 text-right text-body-sm font-semibold tabular-nums text-foreground">{formatPrice(l.cost ?? 0)}</p>
                </li>
              ))}
              <li className="flex items-baseline justify-between bg-secondary/60 px-4 py-3">
                <span className="text-body font-semibold">Total</span>
                <span className="text-title font-semibold tabular-nums">{formatPrice(total)}</span>
              </li>
            </ul>
            {method === "cash" && total > 0 && (
              <p className={cn("flex items-center gap-2 rounded-card border px-4 py-3 text-body-sm", toneSoft["money-out"])}>
                <Wallet className="size-5 shrink-0" aria-hidden /> Salen {formatPrice(total)} de la caja. No hace falta anotarlo otra vez en Caja.
              </p>
            )}
            {method === "credit" && (
              <p className={cn("flex items-center gap-2 rounded-card border px-4 py-3 text-body-sm", toneSoft.attention)}>
                <Clock3 className="size-5 shrink-0" aria-hidden /> Quedas debiendo {formatPrice(total)} a {supplier?.name}. Lo marcas pagado en Compras.
              </p>
            )}
            {error && (
              <p role="alert" className={cn("rounded-card border px-4 py-3 text-body-sm", toneSoft["money-out"])}>
                {error}
              </p>
            )}
          </WizardStep>
        )}
      </div>

      <WizardFooter
        onBack={() => {
          const back = BACK[step];
          setError(null);
          if (back) setStep(back);
          else onClose();
        }}
        backLabel={BACK[step] ? "Atrás" : "Cancelar"}
        label={step === "confirm" ? "Guardar compra" : "Continuar"}
        icon={step === "confirm" ? CircleCheck : undefined}
        tone={step === "confirm" ? "money-in" : "neutral"}
        onNext={next}
        pending={pending}
        missing={context ? missing[step] : loadError ? null : " "}
      />
    </>
  );
}

function newLine(ingredient: Ingredient): PurchaseLineDraft {
  return { ingredientId: ingredient.id, quantity: "", cost: "", inPacks: ingredient.pack_size !== null };
}

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-card px-4 py-3">
      <dt className="text-caption text-muted-foreground">{label}</dt>
      <dd className="truncate text-body-sm font-semibold text-foreground">{value}</dd>
    </div>
  );
}

function SupplierOption({
  icon: Icon,
  title,
  detail,
  selected,
  onSelect,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  detail: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        posPressable,
        "flex min-h-16 items-center gap-3 rounded-card border-2 bg-card px-3 py-2.5 text-left",
        selected ? "border-foreground shadow-md" : "border-border hover:border-border-strong"
      )}
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-control border border-border bg-secondary">
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-semibold text-foreground">{title}</span>
        <span className="block truncate text-meta text-muted-foreground">{detail}</span>
      </span>
      {selected && <Check className="size-5 shrink-0" strokeWidth={3} aria-hidden />}
    </button>
  );
}

type ParsedLine = { draft: PurchaseLineDraft; ingredient: Ingredient | undefined; quantity: number | null; cost: number | null };

function ItemsStep({
  restaurantId,
  context,
  parsed,
  total,
  setLines,
  reload,
}: {
  restaurantId: string;
  context: PurchaseContext;
  parsed: ParsedLine[];
  total: number;
  setLines: React.Dispatch<React.SetStateAction<PurchaseLineDraft[]>>;
  reload: () => Promise<PurchaseContext | null>;
}) {
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);

  const options = useMemo(() => {
    const used = new Set(parsed.map((l) => l.draft.ingredientId));
    const term = normalizeText(query.trim());
    const rank = { out: 0, low: 1, ok: 2 } as const;
    return context.ingredients
      .filter((i) => !used.has(i.id) && (!term || normalizeText(i.name).includes(term)))
      .sort((a, b) => rank[stockLevel(a)] - rank[stockLevel(b)]);
  }, [context.ingredients, parsed, query]);

  function add(ingredient: Ingredient) {
    setLines((all) => [...all, newLine(ingredient)]);
    setQuery("");
  }
  const patch = (id: string, change: Partial<PurchaseLineDraft>) =>
    setLines((all) => all.map((l) => (l.ingredientId === id ? { ...l, ...change } : l)));

  return (
    <WizardStep id="items" title="¿Qué llegó y cuánto costó?" hint="Escribe la cantidad y lo que pagaste en total por cada cosa.">
      {parsed.length > 0 && (
        <ul className="flex flex-col gap-3">
          {parsed.map((l, index) => {
            const i = l.ingredient;
            if (!i) return null;
            const unitCost = l.quantity && l.cost !== null ? l.cost / l.quantity : null;
            const change = unitCost !== null && i.avg_cost > 0 ? ((unitCost - i.avg_cost) / i.avg_cost) * 100 : null;
            return (
              <li key={i.id} className="rounded-card border border-border bg-card p-3 shadow-sm sm:p-4">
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
                <div className="mt-3 grid grid-cols-2 items-end gap-3">
                  <div>
                    <Label htmlFor={`qty-${i.id}`} className="mb-1.5 block text-body-sm font-medium">¿Cuánto llegó?</Label>
                    <AmountInput
                      id={`qty-${i.id}`}
                      autoFocus={index === parsed.length - 1 && l.draft.quantity === ""}
                      value={l.draft.quantity}
                      onChange={(quantity) => patch(i.id, { quantity })}
                      suffix={l.draft.inPacks && i.pack_name ? i.pack_name : unitMany(i.unit)}
                      placeholder="0"
                      invalid={l.draft.quantity.trim() !== "" && l.quantity === null}
                    />
                  </div>
                  <div>
                    <Label htmlFor={`cost-${i.id}`} className="mb-1.5 block text-body-sm font-medium">¿Cuánto pagaste en total?</Label>
                    <AmountInput
                      id={`cost-${i.id}`}
                      value={l.draft.cost}
                      onChange={(cost) => patch(i.id, { cost })}
                      prefix="$"
                      placeholder="0,00"
                      invalid={l.draft.cost.trim() !== "" && l.cost === null}
                    />
                  </div>
                </div>
                <div className="mt-2.5 flex min-h-6 flex-wrap items-center justify-between gap-x-4 gap-y-2 text-meta text-muted-foreground">
                  {i.pack_name && i.pack_size ? (
                    <SegmentedControl
                      aria-label={`Medida de ${i.name}`}
                      size="sm"
                      value={l.draft.inPacks ? "pack" : "unit"}
                      onValueChange={(v) => patch(i.id, { inPacks: v === "pack" })}
                      options={[
                        { value: "pack", label: `${i.pack_name} de ${formatNumber(i.pack_size)}` },
                        { value: "unit", label: unitMany(i.unit) },
                      ]}
                    />
                  ) : (
                    <span>{i.avg_cost > 0 ? `Antes: ${formatUnitCost(i.avg_cost)} cada ${unitOne(i.unit)}` : ""}</span>
                  )}
                  {unitCost !== null && (
                    <span className="flex items-center gap-1.5 font-medium text-foreground">
                      Sale a {formatUnitCost(unitCost)} cada {unitOne(i.unit)}
                      {change !== null && Math.abs(change) >= 5 && (
                        <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-caption font-semibold", toneSoft[change > 0 ? "money-out" : "money-in"])}>
                          {change > 0 ? <TrendingUp className="size-3.5" aria-hidden /> : <TrendingDown className="size-3.5" aria-hidden />}
                          {change > 0 ? "Subió" : "Bajó"} {Math.round(Math.abs(change))}%
                        </span>
                      )}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
          <li className="flex items-baseline justify-between px-1">
            <span className="text-body font-semibold text-foreground">Total de la compra</span>
            <span className="text-title font-semibold tabular-nums">{formatPrice(total)}</span>
          </li>
        </ul>
      )}

      <section aria-label="Agregar a la compra" className="flex flex-col gap-3 rounded-card border border-dashed border-border-strong p-3 sm:p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (query.trim() && options[0]) add(options[0]);
            }}
            placeholder={parsed.length > 0 ? "Agregar otro insumo" : "Buscar insumo"}
            aria-label="Buscar insumo para agregar"
            className="h-12 bg-card pl-12 text-body"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {options.slice(0, query.trim() ? 20 : 12).map((i) => {
            const level = stockLevel(i);
            return (
              <button
                key={i.id}
                type="button"
                onClick={() => add(i)}
                className={cn(posPressable, "flex min-h-11 items-center gap-2 rounded-full border px-4 text-body-sm font-semibold", toneSoft[LEVEL_TONE[level]], level === "ok" && "bg-card")}
              >
                <Plus className="size-4" aria-hidden /> {i.name}
                {level !== "ok" && <span className="text-caption font-medium">{level === "out" ? "se acabó" : "queda poco"}</span>}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setCreating(true)}
            className={cn(posPressable, "flex min-h-11 items-center gap-2 rounded-full px-3 text-body-sm font-semibold text-primary hover:underline")}
          >
            <Plus className="size-4" aria-hidden /> {query.trim() ? `Crear «${query.trim()}»` : "Crear insumo nuevo"}
          </button>
        </div>
      </section>

      <IngredientFormDialog
        restaurantId={restaurantId}
        open={creating}
        onOpenChange={setCreating}
        draftName={query.trim()}
        askStock={false}
        onSaved={(id) => {
          void reload().then((c) => {
            const created = c?.ingredients.find((i) => i.id === id);
            if (created) add(created);
          });
        }}
      />
    </WizardStep>
  );
}
