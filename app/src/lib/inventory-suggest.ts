import { normalizeText } from "@/lib/utils";
import type { Ingredient, IngredientCategory, IngredientUnit, Recipe } from "@/types/inventory";

/**
 * Sugerencias para el arranque: lee los nombres de la carta y propone qué
 * insumos llevar y cuánto gasta cada plato, para no empezar de cero. Nunca
 * inventa una cantidad: si el nombre no la dice ("costilla BBQ"), queda vacía
 * para que la escriba quien sabe. La persona siempre confirma.
 */

type Dish = Pick<Recipe, "variant_id" | "name" | "variant_name" | "category">;

export type IngredientSuggestion = {
  name: string;
  unit: IngredientUnit;
  category: IngredientCategory;
  /** Se vende tal cual (una cerveza): su receta es 1 a 1. */
  variantId?: string;
  /** Platos donde aparece. */
  dishes: string[];
};

export type RecipeSuggestion =
  | { kind: "none" }
  | { kind: "recipe"; items: { ingredientId: string; quantity: number | null; unit: IngredientUnit }[] };

type Known = { name: string; unit: IngredientUnit; category: IngredientCategory; match: RegExp };

// Solo lo caro o lo que se acaba. Arroz, aceite y sal no: cuesta más contarlos que perderlos.
const KNOWN: Known[] = [
  { name: "Cuy", unit: "unit", category: "carnes", match: /\bcuy(es)?\b/ },
  { name: "Gallina", unit: "unit", category: "carnes", match: /\bgallinas?\b/ },
  { name: "Cecina", unit: "lb", category: "carnes", match: /\bcecinas?\b/ },
  { name: "Costilla de cerdo", unit: "lb", category: "carnes", match: /\bcostillas?\b/ },
  { name: "Chuleta", unit: "lb", category: "carnes", match: /\bchuletas?\b/ },
  { name: "Fritada", unit: "lb", category: "carnes", match: /\bfritada\b/ },
  { name: "Hornado", unit: "lb", category: "carnes", match: /\bhornado\b/ },
  { name: "Carne de res", unit: "lb", category: "carnes", match: /\b(res|lomo|bistec|churrasco|hamburguesas?)\b/ },
  { name: "Chivo", unit: "lb", category: "carnes", match: /\bchivo\b/ },
  { name: "Borrego", unit: "lb", category: "carnes", match: /\bborrego\b/ },
  { name: "Alitas de pollo", unit: "lb", category: "carnes", match: /\balitas?\b/ },
  { name: "Pechuga de pollo", unit: "lb", category: "carnes", match: /\b(pechugas?|pechuguines|nuggets)\b/ },
  { name: "Pollo", unit: "lb", category: "carnes", match: /\bpollos?\b/ },
  { name: "Camarón", unit: "lb", category: "mariscos", match: /\bcamaron(es)?\b/ },
  { name: "Pescado", unit: "lb", category: "mariscos", match: /\b(pescados?|corvina|tilapia|trucha|picudo)\b/ },
  { name: "Concha", unit: "unit", category: "mariscos", match: /\bconchas?\b/ },
  { name: "Calamar", unit: "lb", category: "mariscos", match: /\bcalamar(es)?\b/ },
  { name: "Pulpo", unit: "lb", category: "mariscos", match: /\bpulpo\b/ },
  { name: "Cangrejo", unit: "unit", category: "mariscos", match: /\bcangrejos?\b/ },
];

/** Bebidas que se compran y se venden cerradas. */
const BOTTLED = /\b(cervezas?|gaseosas?|colas?|agua (con|sin) gas|agua mineral|energizantes?|botellas?)\b/;

const dishLabel = (d: Dish) => (d.variant_name ? `${d.name} ${d.variant_name}` : d.name);

function isBottled(text: string): boolean {
  return BOTTLED.test(text) && !/\b(jarra|vaso|copa|hervido)\b/.test(text);
}

function knownIn(text: string): Known[] {
  let found = KNOWN.filter((k) => k.match.test(text));
  // "Ceviche ecuatoriano" no dice de qué es: lo usual es camarón, y el mixto
  // lleva también pescado. La cantidad queda vacía, así que alguien lo revisa.
  if (found.length === 0 && /\bceviches?\b/.test(text)) {
    const usual = /\bmixtos?\b/.test(text) ? ["Camarón", "Pescado"] : ["Camarón"];
    found = KNOWN.filter((k) => usual.includes(k.name));
  }
  // "Alitas de pollo" y "pechuga de pollo" ya son el pollo.
  const specific = found.some((k) => k.name === "Alitas de pollo" || k.name === "Pechuga de pollo");
  return specific ? found.filter((k) => k.name !== "Pollo") : found;
}

/**
 * Cuánto del insumo dice el nombre: "1/2 cuy" y "medio cuy" → 0,5 · "cuy
 * entero" → 1 · "gallina cuyada 1/4" → 0,25 · "presa de cuy" → null.
 * Solo para lo que se cuenta por unidad.
 */
export function quantityInName(text: string, match: RegExp): number | null {
  const parts = normalizeText(text).split(/\s+y\s+|\s+con\s+|\+|,/);
  const part = parts.find((p) => match.test(p));
  if (!part) return null;
  if (/\b(presas?|porcion|bocados?)\b/.test(part)) return null;
  const fraction = /(\d+)\s*\/\s*(\d+)/.exec(part);
  if (fraction && Number(fraction[2]) > 0) return Number(fraction[1]) / Number(fraction[2]);
  if (/\bmedi[oa]\b/.test(part)) return 0.5;
  if (/\bcuarto\b/.test(part)) return 0.25;
  if (/\benter[oa]s?\b/.test(part)) return 1;
  return null;
}

export function suggestIngredients(dishes: Dish[]): IngredientSuggestion[] {
  const byName = new Map<string, IngredientSuggestion>();
  for (const dish of dishes) {
    const label = dishLabel(dish);
    const text = normalizeText(label);
    if (isBottled(text)) {
      byName.set(label, { name: label.slice(0, 60), unit: "unit", category: "bebidas", variantId: dish.variant_id, dishes: [label] });
      continue;
    }
    for (const k of knownIn(text)) {
      const current = byName.get(k.name);
      if (current) current.dishes.push(label);
      else byName.set(k.name, { name: k.name, unit: k.unit, category: k.category, dishes: [label] });
    }
  }
  return [...byName.values()];
}

/** Receta propuesta con los insumos que ya existen; "none" = no descuenta. */
export function suggestRecipe(dish: Dish, ingredients: Pick<Ingredient, "id" | "name" | "unit">[]): RecipeSuggestion {
  const label = dishLabel(dish);
  const text = normalizeText(label);

  const sameName = ingredients.find((i) => i.unit === "unit" && normalizeText(i.name) === text);
  if (sameName) return { kind: "recipe", items: [{ ingredientId: sameName.id, quantity: 1, unit: "unit" }] };

  const items = knownIn(text).flatMap((k) => {
    const ingredient = ingredients.find((i) => k.match.test(normalizeText(i.name)) && knownIn(normalizeText(i.name))[0]?.name === k.name);
    if (!ingredient) return [];
    return [
      {
        ingredientId: ingredient.id,
        quantity: ingredient.unit === "unit" ? quantityInName(label, k.match) : null,
        unit: ingredient.unit,
      },
    ];
  });
  return items.length > 0 ? { kind: "recipe", items } : { kind: "none" };
}

/** Lista para guardar sin tocarla: no descuenta, o todas las cantidades salieron del nombre. */
export function isComplete(s: RecipeSuggestion): boolean {
  return s.kind === "none" || s.items.every((i) => i.quantity !== null && i.quantity > 0);
}
