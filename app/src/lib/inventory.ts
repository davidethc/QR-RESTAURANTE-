import type {
  ExpenseCategory,
  Ingredient,
  IngredientCategory,
  IngredientUnit,
  PurchasePayment,
  StockMovementType,
} from "@/types/inventory";

/**
 * Cuentas y textos del inventario. La base es la que manda (convierte y
 * descuenta con las mismas reglas); aquí se calcula solo para mostrar.
 */

// ── Medidas ────────────────────────────────────────────────────────────────

export const UNITS: IngredientUnit[] = ["unit", "lb", "kg", "g", "oz", "l", "ml"];

/** Las que se ofrecen primero: lo que se usa al comprar en Ecuador. */
export const MAIN_UNITS: IngredientUnit[] = ["unit", "lb", "kg", "l"];

const UNIT_TEXT: Record<IngredientUnit, { one: string; many: string; short: string; kind: "count" | "mass" | "volume"; factor: number }> = {
  unit: { one: "unidad", many: "unidades", short: "u", kind: "count", factor: 1 },
  lb: { one: "libra", many: "libras", short: "lb", kind: "mass", factor: 453.59237 },
  kg: { one: "kilo", many: "kilos", short: "kg", kind: "mass", factor: 1000 },
  g: { one: "gramo", many: "gramos", short: "g", kind: "mass", factor: 1 },
  oz: { one: "onza", many: "onzas", short: "oz", kind: "mass", factor: 28.349523125 },
  l: { one: "litro", many: "litros", short: "L", kind: "volume", factor: 1000 },
  ml: { one: "mililitro", many: "mililitros", short: "ml", kind: "volume", factor: 1 },
};

export const unitOne = (unit: IngredientUnit) => UNIT_TEXT[unit].one;
export const unitMany = (unit: IngredientUnit) => UNIT_TEXT[unit].many;
export const unitShort = (unit: IngredientUnit) => UNIT_TEXT[unit].short;

/** Medidas en las que se puede escribir una receta de un insumo guardado en `unit`. */
export function compatibleUnits(unit: IngredientUnit): IngredientUnit[] {
  return UNITS.filter((u) => UNIT_TEXT[u].kind === UNIT_TEXT[unit].kind);
}

export function convertQuantity(quantity: number, from: IngredientUnit, to: IngredientUnit): number {
  if (from === to) return quantity;
  return (quantity * UNIT_TEXT[from].factor) / UNIT_TEXT[to].factor;
}

// ── Cantidades ─────────────────────────────────────────────────────────────

const FRACTIONS: [number, string][] = [
  [0.125, "⅛"],
  [0.25, "¼"],
  [0.5, "½"],
  [0.75, "¾"],
];

/** 2.5 → "2 ½" · 0.333 → "0,33" · 24 → "24". */
export function formatNumber(value: number): string {
  const abs = Math.abs(value);
  const whole = Math.floor(abs + 1e-6);
  const fraction = FRACTIONS.find(([f]) => Math.abs(abs - whole - f) < 1e-4)?.[1];
  const text = fraction
    ? `${whole > 0 ? `${whole}\u00a0` : ""}${fraction}`
    : new Intl.NumberFormat("es-EC", { maximumFractionDigits: 2 }).format(abs);
  return value < 0 && text !== "0" ? `−${text}` : text;
}

/** "2 ½ libras" · "1 unidad" · corta: "2 ½ lb". */
export function formatQuantity(value: number, unit: IngredientUnit, style: "long" | "short" = "long"): string {
  if (style === "short") return `${formatNumber(value)} ${UNIT_TEXT[unit].short}`;
  const abs = Math.abs(value);
  return `${formatNumber(value)} ${abs > 0 && abs <= 1 ? UNIT_TEXT[unit].one : UNIT_TEXT[unit].many}`;
}

/**
 * Lee lo que la persona escribe: "12", "2,5", "2.5", "1/2", "1 1/2", "½".
 * null = vacío o no es un número.
 */
export function parseQuantity(text: string): number | null {
  let t = text.trim();
  if (t === "") return null;
  for (const [value, glyph] of FRACTIONS) t = t.replace(glyph, ` ${value * 8}/8`);
  t = t.trim().replace(/\s+/g, " ").replace(/,/g, ".");
  const mixed = /^(?:(\d+) )?(\d+)\/(\d+)$/.exec(t);
  if (mixed) {
    const divisor = Number(mixed[3]);
    return divisor === 0 ? null : Number(mixed[1] ?? 0) + Number(mixed[2]) / divisor;
  }
  return /^\d*\.?\d+$|^\d+\.$/.test(t) ? Number(t) : null;
}

/**
 * Total en dólares. Como una cantidad, pero "1.200" y "1,200" son mil
 * doscientos (el dinero no lleva tres decimales) y vale "1.200,50".
 */
export function parseMoney(text: string): number | null {
  const t = text.trim().replace(/^\$\s*/, "");
  const thousands = /^([1-9]\d{0,2}(?:([.,])\d{3})(?:\2\d{3})*)(?:([.,])(\d{1,2}))?$/.exec(t);
  if (thousands && thousands[3] !== thousands[2]) {
    return Number(`${thousands[1].replace(/[.,]/g, "")}.${thousands[4] ?? "0"}`);
  }
  const value = parseQuantity(t);
  return value === null ? null : Math.round(value * 100) / 100;
}

/** Número → texto editable ("2,5"), para reabrir un campo. */
export function quantityToText(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "";
  return String(Math.round(value * 10000) / 10000).replace(".", ",");
}

/** Costo por medida: los centavos no alcanzan para un gramo. */
export function formatUnitCost(value: number): string {
  return new Intl.NumberFormat("es-EC", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: value > 0 && value < 0.1 ? 4 : 2,
  }).format(value);
}

// ── Estado del stock ───────────────────────────────────────────────────────

export type StockLevel = "out" | "low" | "ok";

export function stockLevel(i: Pick<Ingredient, "stock_qty" | "min_stock">): StockLevel {
  if (i.stock_qty <= 0) return "out";
  return i.stock_qty <= i.min_stock ? "low" : "ok";
}

export const STOCK_LEVEL_LABEL: Record<StockLevel, string> = { out: "Se acabó", low: "Queda poco", ok: "Bien" };

/** Para cuántos días alcanza al ritmo actual; null si aún no hay consumo. */
export function daysLeft(i: Pick<Ingredient, "stock_qty" | "daily_use">): number | null {
  if (i.daily_use <= 0 || i.stock_qty <= 0) return null;
  return i.stock_qty / i.daily_use;
}

export function daysLeftLabel(i: Pick<Ingredient, "stock_qty" | "daily_use">): string | null {
  const days = daysLeft(i);
  if (days === null) return null;
  if (days < 1) return "Alcanza para hoy";
  if (days > 60) return "Alcanza para más de 2 meses";
  const n = Math.round(days);
  return `Alcanza para ${n} ${n === 1 ? "día" : "días"}`;
}

export function stockValue(ingredients: Pick<Ingredient, "stock_qty" | "avg_cost">[]): number {
  return ingredients.reduce((sum, i) => sum + Math.max(0, i.stock_qty) * i.avg_cost, 0);
}

// ── Recetas ────────────────────────────────────────────────────────────────

export type RecipeCost = { cost: number; /** A algún insumo le falta el costo. */ incomplete: boolean };

export function recipeCost(
  items: { ingredient_id: string; stock_quantity: number }[],
  costs: ReadonlyMap<string, Pick<Ingredient, "avg_cost">>
): RecipeCost {
  let cost = 0;
  let incomplete = false;
  for (const item of items) {
    const unitCost = costs.get(item.ingredient_id)?.avg_cost ?? 0;
    if (unitCost <= 0) incomplete = true;
    cost += item.stock_quantity * unitCost;
  }
  return { cost, incomplete };
}

/** Porcentaje del precio que queda después del costo. */
export function marginPercent(price: number, cost: number): number | null {
  return price > 0 ? ((price - cost) / price) * 100 : null;
}

// ── Nombres ────────────────────────────────────────────────────────────────

export const INGREDIENT_CATEGORIES: { value: IngredientCategory; label: string }[] = [
  { value: "carnes", label: "Carnes" },
  { value: "mariscos", label: "Mariscos" },
  { value: "bebidas", label: "Bebidas" },
  { value: "verduras", label: "Verduras" },
  { value: "postres", label: "Postres" },
  { value: "abarrotes", label: "Abarrotes" },
  { value: "otros", label: "Otros" },
];

export const CATEGORY_LABEL = Object.fromEntries(
  INGREDIENT_CATEGORIES.map((c) => [c.value, c.label])
) as Record<IngredientCategory, string>;

export const MOVEMENT_LABEL: Record<StockMovementType, string> = {
  INITIAL: "Había al empezar",
  PURCHASE: "Compra",
  PURCHASE_VOID: "Compra anulada",
  SALE: "Venta",
  SALE_REVERSAL: "Venta cancelada",
  COUNT: "Conteo",
};

export const PAYMENT_LABEL: Record<PurchasePayment, string> = {
  cash: "Efectivo de la caja",
  transfer: "Transferencia",
  credit: "Por pagar",
};

/** Orden para contar: por tipo (carnes juntas, bebidas juntas) y luego por nombre. */
export function byCategory<T extends { name: string; category: IngredientCategory }>(items: readonly T[]): T[] {
  const order = (c: IngredientCategory) => INGREDIENT_CATEGORIES.findIndex((x) => x.value === c);
  return [...items].sort((a, b) => order(a.category) - order(b.category) || a.name.localeCompare(b.name, "es"));
}

export const EXPENSE_CATEGORIES: { value: ExpenseCategory; label: string }[] = [
  { value: "mercado", label: "Mercado y abarrotes" },
  { value: "gas", label: "Gas" },
  { value: "sueldos", label: "Sueldos" },
  { value: "arriendo", label: "Arriendo" },
  { value: "luz", label: "Luz" },
  { value: "agua", label: "Agua" },
  { value: "internet", label: "Internet y teléfono" },
  { value: "limpieza", label: "Limpieza" },
  { value: "transporte", label: "Transporte" },
  { value: "mantenimiento", label: "Arreglos" },
  { value: "publicidad", label: "Publicidad" },
  { value: "impuestos", label: "Impuestos" },
  { value: "otros", label: "Otro" },
];

export const EXPENSE_LABEL = Object.fromEntries(
  EXPENSE_CATEGORIES.map((c) => [c.value, c.label])
) as Record<ExpenseCategory, string>;

/** "2026-12-17" → "17 dic" (la fecha ya es local: no se convierte de zona). */
export function formatDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("es-EC", { day: "numeric", month: "short", timeZone: "UTC" })
    .format(new Date(Date.UTC(y, m - 1, d)))
    .replace(".", "");
}
