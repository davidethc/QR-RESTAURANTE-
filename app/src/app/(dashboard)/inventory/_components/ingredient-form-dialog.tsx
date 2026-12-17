"use client";

import { useState } from "react";
import { Loader2, PackagePlus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ChipGroup } from "@/components/shared/chip-group";
import { saveIngredient } from "@/lib/actions/inventory";
import { INGREDIENT_CATEGORIES, parseQuantity, quantityToText, unitMany, unitOne, UNITS } from "@/lib/inventory";
import { notify } from "@/lib/notifications";
import type { Ingredient, IngredientCategory, IngredientUnit } from "@/types/inventory";
import { AmountInput } from "./amount-input";
import { CATEGORY_ICON } from "./ingredient-icon";

/**
 * Crear o editar un insumo: nombre, en qué se mide y de qué tipo es. Al
 * crearlo se puede decir cuánto hay y cuánto costó (`askStock`); desde una
 * compra no hace falta, porque eso lo trae la compra.
 */
export function IngredientFormDialog({
  restaurantId,
  open,
  onOpenChange,
  ingredient = null,
  draftName = "",
  askStock = true,
  onSaved,
}: {
  restaurantId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ingredient?: Ingredient | null;
  draftName?: string;
  askStock?: boolean;
  onSaved: (id: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[94dvh] gap-5 overflow-y-auto p-5 sm:max-w-lg">
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2 text-title-sm">
            <PackagePlus className="size-5" aria-hidden /> {ingredient ? "Editar insumo" : "Nuevo insumo"}
          </DialogTitle>
          <DialogDescription className="text-body-sm">Algo que compras y se va gastando con cada plato.</DialogDescription>
        </DialogHeader>
        {open && (
          <IngredientForm
            key={ingredient?.id ?? "new"}
            restaurantId={restaurantId}
            ingredient={ingredient}
            draftName={draftName}
            askStock={askStock && !ingredient}
            onCancel={() => onOpenChange(false)}
            onSaved={(id) => {
              onOpenChange(false);
              onSaved(id);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function IngredientForm({
  restaurantId,
  ingredient,
  draftName,
  askStock,
  onCancel,
  onSaved,
}: {
  restaurantId: string;
  ingredient: Ingredient | null;
  draftName: string;
  askStock: boolean;
  onCancel: () => void;
  onSaved: (id: string) => void;
}) {
  const [name, setName] = useState(ingredient?.name ?? draftName);
  const [unit, setUnit] = useState<IngredientUnit>(ingredient?.unit ?? "unit");
  const [category, setCategory] = useState<IngredientCategory>(ingredient?.category ?? "carnes");
  const [stock, setStock] = useState("");
  const [cost, setCost] = useState("");
  const [min, setMin] = useState(quantityToText(ingredient?.min_stock || null));
  const [packName, setPackName] = useState(ingredient?.pack_name ?? "");
  const [packSize, setPackSize] = useState(quantityToText(ingredient?.pack_size));
  const [showPack, setShowPack] = useState(Boolean(ingredient?.pack_name));
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [pending, setPending] = useState(false);

  const fieldError = (field: string) => (error?.field === field ? [{ message: error.message }] : []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    // "abc" o "1/0" no se pueden guardar como cero en silencio.
    for (const [field, text] of [["initialQuantity", stock], ["unitCost", cost], ["minStock", min], ["packSize", showPack ? packSize : ""]] as const) {
      if (text.trim() !== "" && parseQuantity(text) === null) return setError({ field, message: "Escribe solo números, por ejemplo 2,5." });
    }
    setPending(true);
    setError(null);
    const result = await saveIngredient({
      restaurantId,
      ingredientId: ingredient?.id ?? null,
      name,
      unit,
      category,
      minStock: parseQuantity(min) ?? 0,
      packName: showPack ? packName : null,
      packSize: showPack ? parseQuantity(packSize) : null,
      ...(askStock ? { initialQuantity: parseQuantity(stock) ?? 0, unitCost: parseQuantity(cost) ?? 0 } : {}),
    });
    setPending(false);
    if (!result.ok) return setError({ message: result.error, field: result.field });
    notify.success(ingredient ? "Insumo actualizado" : "Insumo agregado");
    onSaved(result.data);
  }

  const known = ["name", "initialQuantity", "unitCost", "minStock", "packSize", "packName"];

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Field>
        <FieldLabel htmlFor="ing-name">Nombre</FieldLabel>
        <Input
          id="ing-name"
          autoFocus
          autoComplete="off"
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ej: Camarón"
          className="h-12 text-body"
          aria-invalid={error?.field === "name" || undefined}
        />
        <FieldError errors={fieldError("name")} />
      </Field>

      <fieldset>
        <legend className="mb-2 text-body-sm font-medium text-foreground">¿En qué lo mides?</legend>
        <ChipGroup
          label="Medida"
          value={unit}
          onChange={setUnit}
          options={UNITS.map((u) => ({ value: u, label: capitalize(unitOne(u)) }))}
        />
        <p className="mt-2 text-meta text-muted-foreground">Elige como lo compras. En la receta puedes usar otra, por ejemplo onzas.</p>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-body-sm font-medium text-foreground">¿Qué es?</legend>
        <ChipGroup
          label="Tipo"
          value={category}
          onChange={setCategory}
          options={INGREDIENT_CATEGORIES.map((c) => ({ value: c.value, label: c.label, icon: CATEGORY_ICON[c.value] }))}
        />
      </fieldset>

      {askStock && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="ing-stock">¿Cuánto hay ahora?</FieldLabel>
            <AmountInput id="ing-stock" value={stock} onChange={setStock} suffix={unitMany(unit)} placeholder="0" invalid={error?.field === "initialQuantity"} />
            <FieldError errors={fieldError("initialQuantity")} />
          </Field>
          <Field>
            <FieldLabel htmlFor="ing-cost">¿Cuánto cuesta cada {unitOne(unit)}?</FieldLabel>
            <AmountInput id="ing-cost" value={cost} onChange={setCost} prefix="$" placeholder="0,00" invalid={error?.field === "unitCost"} />
            <FieldError errors={fieldError("unitCost")} />
          </Field>
        </div>
      )}

      <Field>
        <FieldLabel htmlFor="ing-min">Avisarme cuando queden</FieldLabel>
        <AmountInput id="ing-min" value={min} onChange={setMin} suffix={unitMany(unit)} placeholder="0" invalid={error?.field === "minStock"} className="sm:w-1/2" />
        <FieldError errors={fieldError("minStock")} />
      </Field>

      {showPack ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="ing-pack">Llega en</FieldLabel>
            <Input id="ing-pack" autoComplete="off" maxLength={20} value={packName} onChange={(e) => setPackName(e.target.value)} placeholder="jaba, caja, funda" className="h-12 text-body" />
            <FieldError errors={fieldError("packName")} />
          </Field>
          <Field>
            <FieldLabel htmlFor="ing-pack-size">Que trae</FieldLabel>
            <AmountInput id="ing-pack-size" value={packSize} onChange={setPackSize} suffix={unitMany(unit)} placeholder="12" invalid={error?.field === "packSize"} />
            <FieldError errors={fieldError("packSize")} />
          </Field>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setShowPack(true)}
          className="flex min-h-11 items-center gap-2 self-start rounded-button px-1 text-body-sm font-semibold text-primary hover:underline"
        >
          <Plus className="size-4" aria-hidden /> Lo compro por jabas o cajas
        </button>
      )}

      {error && !known.includes(error.field ?? "") && (
        <p role="alert" className="rounded-control bg-money-out-soft px-3 py-2 text-body-sm text-money-out-soft-foreground">
          {error.message}
        </p>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" className="h-12 px-5" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={pending} className="h-12 px-6 text-body font-semibold">
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          {ingredient ? "Guardar cambios" : "Guardar insumo"}
        </Button>
      </div>
    </form>
  );
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
