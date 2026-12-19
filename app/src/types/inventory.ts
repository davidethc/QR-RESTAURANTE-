export type IngredientUnit = "unit" | "lb" | "kg" | "g" | "oz" | "l" | "ml";
export type IngredientCategory = "carnes" | "mariscos" | "bebidas" | "verduras" | "postres" | "abarrotes" | "otros";

export type Ingredient = {
  id: string;
  name: string;
  unit: IngredientUnit;
  category: IngredientCategory;
  stock_qty: number;
  /** Costo promedio por medida del insumo; 0 = todavía no se sabe. */
  avg_cost: number;
  /** Avisar cuando queden estos o menos (0 = avisar solo al acabarse). */
  min_stock: number;
  /** Cómo llega del proveedor: "jaba" de 12. */
  pack_name: string | null;
  pack_size: number | null;
  /** false = todavía no se dijo cuánto había al empezar. */
  initialized: boolean;
  /** Platos de la carta que lo usan. */
  dishes: number;
  /** Cuánto se gasta al día (últimas 2 semanas). */
  daily_use: number;
};

export type Inventory = {
  enabled: boolean;
  /** null = nunca se activó: se muestra el arranque guiado. */
  enabled_at: string | null;
  auto_sold_out: boolean;
  /** Platos activos sin receta ni "no descuenta". */
  pending_recipes: number;
  ingredients: Ingredient[];
};

export type RecipeItem = {
  ingredient_id: string;
  quantity: number;
  unit: IngredientUnit;
  /** La misma cantidad en la medida del insumo. */
  stock_quantity: number;
};

export type Recipe = {
  variant_id: string;
  product_id: string;
  name: string;
  variant_name: string | null;
  category: string | null;
  price: number;
  /** null = sin resolver · false = no descuenta. */
  tracks: boolean | null;
  items: RecipeItem[];
};

export type StockMovementType = "INITIAL" | "PURCHASE" | "PURCHASE_VOID" | "SALE" | "SALE_REVERSAL" | "COUNT";

export type StockMovement = {
  id: number;
  type: StockMovementType;
  quantity: number;
  unit_cost: number;
  stock_after: number;
  created_at: string;
  by: string | null;
  detail: string | null;
};

export type Supplier = {
  id: string;
  name: string;
  tax_id: string | null;
  phone: string | null;
  notes: string | null;
};

export type SupplierSummary = Supplier & {
  purchases: number;
  total: number;
  owed: number;
  last_on: string | null;
};

export type PurchasePayment = "cash" | "transfer" | "credit";

export type PurchaseItem = {
  ingredient_id: string;
  name: string;
  unit: IngredientUnit;
  category: IngredientCategory;
  quantity: number;
  total_cost: number;
  unit_cost: number;
};

export type Purchase = {
  id: string;
  number: number;
  status: "POSTED" | "VOID";
  total: number;
  invoice_number: string | null;
  purchased_on: string;
  payment_method: PurchasePayment;
  paid_with: "cash" | "transfer" | null;
  paid_at: string | null;
  note: string | null;
  created_at: string;
  void_reason: string | null;
  supplier_id: string | null;
  supplier_name: string | null;
  created_by_name: string | null;
  items: PurchaseItem[];
};

/** Lo que necesita el asistente de compra al abrirse. */
export type PurchaseContext = {
  ingredients: Ingredient[];
  suppliers: SupplierSummary[];
  cashOpen: boolean;
  today: string;
};

export type InventoryCount = {
  id: string;
  number: number;
  created_at: string;
  diff_value: number;
  items_count: number;
  note: string | null;
  by: string | null;
  differences: { name: string; unit: IngredientUnit; expected: number; counted: number; value: number }[];
};

export type InventoryAlert = {
  id: string;
  name: string;
  unit: IngredientUnit;
  category: IngredientCategory;
  stock_qty: number;
  min_stock: number;
};

export type ExpenseCategory =
  | "mercado" | "sueldos" | "arriendo" | "luz" | "agua" | "gas" | "internet"
  | "limpieza" | "transporte" | "mantenimiento" | "publicidad" | "impuestos" | "otros";

export type Expense = {
  id: string;
  category: ExpenseCategory;
  amount: number;
  description: string | null;
  spent_on: string;
  paid_with: "cash" | "transfer";
  created_at: string;
};

export type ProfitReport = {
  days: 1 | 7 | 30;
  from: string;
  to: string;
  sold: number;
  cost: number;
  /** Vendido de platos sin costo conocido: no se les resta nada. */
  uncosted_sold: number;
  /** Faltante (negativo) o sobrante que encontró el conteo. */
  count_difference: number;
  expenses_total: number;
  /** Gastos anotados en Caja sin categoría (antes de este módulo). */
  loose_cash_expenses: number;
  /** Pagos a proveedor hechos en Caja sin registrar la compra. No se restan. */
  loose_supplier_payments: number;
  profit: number;
  products: {
    name: string;
    quantity: number;
    sold: number;
    cost: number | null;
    profit: number | null;
    margin: number | null;
  }[];
  expenses: Expense[];
};
