"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { callUntypedRpc } from "@/lib/supabase/untyped-rpc";
import { dbFailure } from "@/lib/db-errors";
import { refreshPublicMenuTag } from "@/lib/public-menu-tag";
import { getMyRestaurant } from "@/lib/queries/staff";
import { getOpenCashSessionId } from "@/lib/queries/cash";
import {
  addIngredientsSchema,
  createExpenseSchema,
  createPurchaseSchema,
  expenseIdSchema,
  ingredientIdSchema,
  inventorySettingsSchema,
  payPurchaseSchema,
  postCountSchema,
  saveIngredientSchema,
  saveRecipesSchema,
  saveSupplierSchema,
  setInitialStockSchema,
  stockMovementsSchema,
  supplierIdSchema,
  voidPurchaseSchema,
  type AddIngredientsInput,
  type CreateExpenseInput,
  type CreatePurchaseInput,
  type InventorySettingsInput,
  type PostCountInput,
  type SaveIngredientInput,
  type SaveRecipesInput,
  type SaveSupplierInput,
  type SetInitialStockInput,
} from "@/lib/validations/inventory";
import type { ActionResult } from "@/types/actions";
import type { Expense, Inventory, Purchase, PurchaseContext, StockMovement, Supplier, SupplierSummary } from "@/types/inventory";

/**
 * Inventario, compras y gastos. Se valida la forma, se llama la RPC (que
 * autoriza y mueve stock y dinero en una sola transacción) y se refresca lo
 * que cambió. Ninguna action lanza.
 */

type Refresh = {
  /** Cambió el stock: puede haber platos que se agotan o vuelven a la carta. */
  stock?: boolean;
  /** Entró o salió efectivo de la caja. */
  cash?: boolean;
};

function invalid(error: z.ZodError): { ok: false; error: string; field?: string } {
  const issue = error.issues[0];
  return { ok: false, error: issue?.message ?? "Datos inválidos.", field: issue?.path.at(-1)?.toString() };
}

async function run<T>(fn: string, args: Record<string, unknown>, refresh?: Refresh): Promise<ActionResult<T>> {
  let data: T | null;
  try {
    const supabase = await createClient();
    const result = await callUntypedRpc<T>(supabase, fn, args);
    if (result.error) return dbFailure(result.error, `rpc ${fn}`);
    data = result.data;
  } catch {
    return { ok: false, error: "No se pudo completar la operación. Intenta de nuevo." };
  }
  if (refresh) {
    revalidatePath("/inventory", "layout");
    if (refresh.stock) {
      revalidatePath("/availability");
      await refreshPublicMenuTag();
    }
    if (refresh.cash) {
      revalidatePath("/cash", "layout");
      revalidatePath("/sales");
    }
  }
  return { ok: true, data: data as T };
}

// ── Insumos y recetas ──────────────────────────────────────────────────────

export async function addIngredients(input: AddIngredientsInput): Promise<ActionResult<number>> {
  const parsed = addIngredientsSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return run<number>(
    "add_ingredients",
    {
      p_restaurant_id: parsed.data.restaurantId,
      p_items: parsed.data.items.map((i) => ({ name: i.name, unit: i.unit, category: i.category, variant_id: i.variantId ?? null })),
    },
    {}
  );
}

export async function saveIngredient(input: SaveIngredientInput): Promise<ActionResult<string>> {
  const parsed = saveIngredientSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  return run<string>(
    "save_ingredient",
    {
      p_restaurant_id: v.restaurantId,
      p_ingredient_id: v.ingredientId,
      p_name: v.name,
      p_unit: v.unit,
      p_category: v.category,
      p_min_stock: v.minStock,
      p_pack_name: v.packName ?? null,
      p_pack_size: v.packSize ?? null,
      p_initial_quantity: v.initialQuantity ?? null,
      p_unit_cost: v.unitCost ?? null,
    },
    { stock: true }
  );
}

export async function setInitialStock(input: SetInitialStockInput): Promise<ActionResult<null>> {
  const parsed = setInitialStockSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return run<null>(
    "set_initial_stock",
    {
      p_restaurant_id: parsed.data.restaurantId,
      p_items: parsed.data.items.map((i) => ({
        ingredient_id: i.ingredientId,
        quantity: i.quantity,
        unit_cost: i.unitCost ?? 0,
        min_stock: i.minStock ?? null,
      })),
    },
    { stock: true }
  );
}

export async function archiveIngredient(ingredientId: string): Promise<ActionResult<null>> {
  const parsed = ingredientIdSchema.safeParse({ ingredientId });
  if (!parsed.success) return invalid(parsed.error);
  return run<null>("archive_ingredient", { p_ingredient_id: parsed.data.ingredientId }, {});
}

export async function getStockMovements(ingredientId: string, beforeId: number | null = null): Promise<ActionResult<StockMovement[]>> {
  const parsed = stockMovementsSchema.safeParse({ ingredientId, beforeId });
  if (!parsed.success) return invalid(parsed.error);
  return run<StockMovement[]>("list_stock_movements", {
    p_ingredient_id: parsed.data.ingredientId,
    p_limit: 30,
    p_before_id: parsed.data.beforeId,
  });
}

export async function saveRecipes(input: SaveRecipesInput): Promise<ActionResult<null>> {
  const parsed = saveRecipesSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return run<null>(
    "save_recipes",
    {
      p_restaurant_id: parsed.data.restaurantId,
      p_recipes: parsed.data.recipes.map((r) => ({
        variant_id: r.variantId,
        tracks: r.tracks,
        items: r.tracks ? r.items.map((i) => ({ ingredient_id: i.ingredientId, quantity: i.quantity, unit: i.unit })) : [],
      })),
    },
    { stock: true }
  );
}

export async function setInventorySettings(input: InventorySettingsInput): Promise<ActionResult<null>> {
  const parsed = inventorySettingsSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return run<null>(
    "set_inventory_settings",
    { p_restaurant_id: parsed.data.restaurantId, p_enabled: parsed.data.enabled, p_auto_sold_out: parsed.data.autoSoldOut },
    { stock: true }
  );
}

// ── Proveedores y compras ──────────────────────────────────────────────────

export async function saveSupplier(input: SaveSupplierInput): Promise<ActionResult<Supplier>> {
  const parsed = saveSupplierSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  return run<Supplier>(
    "save_supplier",
    {
      p_restaurant_id: v.restaurantId,
      p_supplier_id: v.supplierId,
      p_name: v.name,
      p_tax_id: v.taxId ?? null,
      p_phone: v.phone ?? null,
      p_notes: v.notes ?? null,
    },
    {}
  );
}

export async function archiveSupplier(supplierId: string): Promise<ActionResult<null>> {
  const parsed = supplierIdSchema.safeParse({ supplierId });
  if (!parsed.success) return invalid(parsed.error);
  return run<null>("archive_supplier", { p_supplier_id: parsed.data.supplierId }, {});
}

/** Datos frescos para registrar una compra (se piden al abrir el asistente). */
export async function getPurchaseContext(): Promise<ActionResult<PurchaseContext>> {
  try {
    const { restaurant } = await getMyRestaurant();
    const args = { p_restaurant_id: restaurant.id };
    const [inventory, suppliers, today, cashSessionId] = await Promise.all([
      run<Inventory>("get_inventory", args),
      run<SupplierSummary[]>("list_suppliers", args),
      run<string>("business_today", args),
      getOpenCashSessionId(restaurant.id),
    ]);
    if (!inventory.ok) return inventory;
    if (!suppliers.ok) return suppliers;
    if (!today.ok) return today;
    return {
      ok: true,
      data: {
        ingredients: inventory.data.ingredients,
        suppliers: suppliers.data,
        today: today.data,
        cashOpen: cashSessionId !== null,
      },
    };
  } catch {
    return { ok: false, error: "No se pudieron cargar los datos de la compra. Intenta de nuevo." };
  }
}

export async function createPurchase(input: CreatePurchaseInput): Promise<ActionResult<Purchase & { replayed: boolean }>> {
  const parsed = createPurchaseSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  return run<Purchase & { replayed: boolean }>(
    "create_purchase",
    {
      p_restaurant_id: v.restaurantId,
      p_supplier_id: v.supplierId,
      p_items: v.items.map((i) => ({ ingredient_id: i.ingredientId, quantity: i.quantity, total_cost: i.totalCost })),
      p_payment_method: v.paymentMethod,
      p_purchased_on: v.purchasedOn,
      p_idempotency_key: v.idempotencyKey,
      p_invoice_number: v.invoiceNumber ?? null,
      p_note: v.note ?? null,
    },
    { stock: true, cash: v.paymentMethod === "cash" }
  );
}

export async function payPurchase(purchaseId: string, paidWith: "cash" | "transfer"): Promise<ActionResult<Purchase>> {
  const parsed = payPurchaseSchema.safeParse({ purchaseId, paidWith });
  if (!parsed.success) return invalid(parsed.error);
  return run<Purchase>(
    "pay_purchase",
    { p_purchase_id: parsed.data.purchaseId, p_paid_with: parsed.data.paidWith },
    { cash: parsed.data.paidWith === "cash" }
  );
}

export async function voidPurchase(purchaseId: string, reason: string): Promise<ActionResult<Purchase>> {
  const parsed = voidPurchaseSchema.safeParse({ purchaseId, reason });
  if (!parsed.success) return invalid(parsed.error);
  return run<Purchase>(
    "void_purchase",
    { p_purchase_id: parsed.data.purchaseId, p_reason: parsed.data.reason },
    { stock: true, cash: true }
  );
}

// ── Conteo ─────────────────────────────────────────────────────────────────

export async function postInventoryCount(
  input: PostCountInput
): Promise<ActionResult<{ id: string; number: number; diff_value: number; replayed: boolean }>> {
  const parsed = postCountSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  return run(
    "post_inventory_count",
    {
      p_restaurant_id: v.restaurantId,
      p_items: v.items.map((i) => ({ ingredient_id: i.ingredientId, seen: i.seen, counted: i.counted })),
      p_idempotency_key: v.idempotencyKey,
      p_note: v.note ?? null,
    },
    { stock: true }
  );
}

// ── Gastos ─────────────────────────────────────────────────────────────────

export async function createExpense(input: CreateExpenseInput): Promise<ActionResult<Expense & { replayed: boolean }>> {
  const parsed = createExpenseSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  return run<Expense & { replayed: boolean }>(
    "create_expense",
    {
      p_restaurant_id: v.restaurantId,
      p_category: v.category,
      p_amount: v.amount,
      p_paid_with: v.paidWith,
      p_spent_on: v.spentOn ?? null,
      p_idempotency_key: v.idempotencyKey,
      p_description: v.description ?? null,
      p_cash_session_id: v.cashSessionId ?? null,
    },
    { cash: true }
  );
}

export async function voidExpense(expenseId: string): Promise<ActionResult<null>> {
  const parsed = expenseIdSchema.safeParse({ expenseId });
  if (!parsed.success) return invalid(parsed.error);
  return run<null>("void_expense", { p_expense_id: parsed.data.expenseId }, { cash: true });
}
