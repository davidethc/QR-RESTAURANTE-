import { z } from "zod";

/**
 * Forma de los datos del inventario. Las reglas (quién puede, que el nombre no
 * se repita, que haya efectivo) viven en las RPCs.
 */

const uuid = (message: string) => z.uuid({ message });
const restaurantId = uuid("Restaurante inválido");
const unit = z.enum(["unit", "lb", "kg", "g", "oz", "l", "ml"], { message: "Elige en qué se mide." });
const category = z.enum(["carnes", "mariscos", "bebidas", "verduras", "postres", "abarrotes", "otros"]);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Revisa la fecha." });

const MAX_QUANTITY = 1_000_000;
const quantity = z
  .number({ message: "Escribe la cantidad." })
  .positive({ message: "La cantidad debe ser mayor que cero." })
  .max(MAX_QUANTITY, { message: "Esa cantidad es demasiado grande." });
const quantityOrZero = z
  .number({ message: "Escribe la cantidad." })
  .min(0, { message: "La cantidad no puede ser negativa." })
  .max(MAX_QUANTITY, { message: "Esa cantidad es demasiado grande." });
const money = z
  .number({ message: "Escribe cuánto costó." })
  .min(0, { message: "El costo no puede ser negativo." })
  .max(MAX_QUANTITY, { message: "Ese monto es demasiado grande." });

const ingredientName = z
  .string()
  .trim()
  .min(2, { message: "Escribe el nombre." })
  .max(60, { message: "El nombre admite hasta 60 letras." });

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, { message })
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

export const addIngredientsSchema = z.object({
  restaurantId,
  items: z
    .array(z.object({ name: ingredientName, unit, category, variantId: uuid("Plato inválido").optional() }))
    .min(1, { message: "Elige al menos un insumo." })
    .max(100, { message: "Agrega hasta 100 insumos a la vez." }),
});
export type AddIngredientsInput = z.input<typeof addIngredientsSchema>;

export const saveIngredientSchema = z
  .object({
    restaurantId,
    ingredientId: uuid("Insumo inválido").nullable(),
    name: ingredientName,
    unit,
    category,
    minStock: quantityOrZero,
    packName: optionalText(20, "El nombre del paquete admite hasta 20 letras."),
    packSize: quantity.nullable().optional(),
    initialQuantity: quantityOrZero.nullable().optional(),
    unitCost: money.nullable().optional(),
  })
  .refine((v) => !v.packName === !v.packSize, {
    path: ["packSize"],
    message: "Escribe cómo llega el paquete y cuántos trae.",
  });
export type SaveIngredientInput = z.input<typeof saveIngredientSchema>;

export const setInitialStockSchema = z.object({
  restaurantId,
  items: z
    .array(
      z.object({
        ingredientId: uuid("Insumo inválido"),
        quantity: quantityOrZero,
        unitCost: money.optional(),
        minStock: quantityOrZero.optional(),
      })
    )
    .min(1)
    .max(300),
});
export type SetInitialStockInput = z.input<typeof setInitialStockSchema>;

export const saveRecipesSchema = z.object({
  restaurantId,
  recipes: z
    .array(
      z
        .object({
          variantId: uuid("Plato inválido"),
          tracks: z.boolean(),
          items: z.array(z.object({ ingredientId: uuid("Insumo inválido"), quantity, unit })).max(30),
        })
        .refine((r) => !r.tracks || r.items.length > 0, { message: "Agrega al menos un insumo al plato." })
    )
    .min(1)
    .max(300),
});
export type SaveRecipesInput = z.input<typeof saveRecipesSchema>;

export const inventorySettingsSchema = z.object({ restaurantId, enabled: z.boolean(), autoSoldOut: z.boolean() });
export type InventorySettingsInput = z.input<typeof inventorySettingsSchema>;

export const ingredientIdSchema = z.object({ ingredientId: uuid("Insumo inválido") });
export const stockMovementsSchema = ingredientIdSchema.extend({ beforeId: z.number().int().positive().nullable() });

export const saveSupplierSchema = z.object({
  restaurantId,
  supplierId: uuid("Proveedor inválido").nullable(),
  name: z
    .string()
    .trim()
    .min(2, { message: "Escribe el nombre del proveedor." })
    .max(80, { message: "El nombre admite hasta 80 letras." }),
  taxId: optionalText(20, "El RUC o la cédula admite hasta 20 letras."),
  phone: optionalText(30, "Revisa el teléfono."),
  notes: optionalText(200, "La nota admite hasta 200 letras."),
});
export type SaveSupplierInput = z.input<typeof saveSupplierSchema>;
export const supplierIdSchema = z.object({ supplierId: uuid("Proveedor inválido") });

export const createPurchaseSchema = z
  .object({
    restaurantId,
    supplierId: uuid("Proveedor inválido").nullable(),
    items: z
      .array(z.object({ ingredientId: uuid("Insumo inválido"), quantity, totalCost: money }))
      .min(1, { message: "Agrega al menos un insumo." })
      .max(100),
    paymentMethod: z.enum(["cash", "transfer", "credit"], { message: "Elige cómo se pagó." }),
    purchasedOn: day,
    invoiceNumber: optionalText(40, "El número de factura admite hasta 40 letras."),
    note: optionalText(300, "La nota admite hasta 300 letras."),
    idempotencyKey: uuid("Falta la clave de la compra"),
  })
  .refine((v) => v.paymentMethod !== "credit" || v.supplierId !== null, {
    path: ["supplierId"],
    message: "Para comprar a crédito elige a qué proveedor le debes.",
  });
export type CreatePurchaseInput = z.input<typeof createPurchaseSchema>;

export const payPurchaseSchema = z.object({
  purchaseId: uuid("Compra inválida"),
  paidWith: z.enum(["cash", "transfer"], { message: "Elige cómo se pagó." }),
});
export const voidPurchaseSchema = z.object({
  purchaseId: uuid("Compra inválida"),
  reason: z
    .string()
    .trim()
    .min(3, { message: "Escribe por qué la anulas (mínimo 3 letras)." })
    .max(200, { message: "El motivo admite hasta 200 letras." }),
});

export const postCountSchema = z.object({
  restaurantId,
  items: z
    .array(
      z.object({
        ingredientId: uuid("Insumo inválido"),
        /** Lo que decía el sistema al escribir el conteo (puede ser negativo). */
        seen: z.number().min(-MAX_QUANTITY).max(MAX_QUANTITY),
        counted: quantityOrZero,
      })
    )
    .min(1, { message: "Cuenta al menos un insumo." })
    .max(300),
  note: optionalText(300, "La nota admite hasta 300 letras."),
  idempotencyKey: uuid("Falta la clave del conteo"),
});
export type PostCountInput = z.input<typeof postCountSchema>;

export const createExpenseSchema = z
  .object({
    restaurantId,
    category: z.enum(
      ["mercado", "sueldos", "arriendo", "luz", "agua", "gas", "internet", "limpieza", "transporte", "mantenimiento", "publicidad", "impuestos", "otros"],
      { message: "Elige de qué es el gasto." }
    ),
    amount: z.number().positive({ message: "Escribe cuánto gastaste." }).max(MAX_QUANTITY),
    paidWith: z.enum(["cash", "transfer"], { message: "Elige con qué se pagó." }),
    /** Sin fecha = hoy (la del día de trabajo del restaurante). */
    spentOn: day.nullable().optional(),
    description: optionalText(200, "La nota admite hasta 200 letras."),
    cashSessionId: uuid("Caja inválida").nullable().optional(),
    idempotencyKey: uuid("Falta la clave del gasto"),
  })
  .refine((v) => v.category !== "otros" || (v.description ?? "").length >= 3, {
    path: ["description"],
    message: "Escribe de qué fue el gasto.",
  });
export type CreateExpenseInput = z.input<typeof createExpenseSchema>;
export const expenseIdSchema = z.object({ expenseId: uuid("Gasto inválido") });
