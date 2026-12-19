import { parseMoney, parseQuantity } from "@/lib/inventory";
import type { Ingredient } from "@/types/inventory";

/** Una línea de la compra tal como se está escribiendo. */
export type PurchaseLineDraft = {
  ingredientId: string;
  quantity: string;
  cost: string;
  /** La cantidad está en paquetes del proveedor (jabas), no en la medida. */
  inPacks: boolean;
};

/** Cantidad en la medida del insumo y costo en centavos exactos; null = falta o está mal. */
export function purchaseLine(
  draft: PurchaseLineDraft,
  ingredient: Pick<Ingredient, "pack_size"> | undefined
): { quantity: number | null; cost: number | null } {
  const typed = parseQuantity(draft.quantity);
  const cost = parseMoney(draft.cost);
  const factor = draft.inPacks ? ingredient?.pack_size ?? 1 : 1;
  return {
    quantity: typed !== null && typed > 0 ? Math.round(typed * factor * 10000) / 10000 : null,
    cost,
  };
}

export function purchaseTotal(lines: { cost: number | null }[]): number {
  return lines.reduce((cents, l) => cents + Math.round((l.cost ?? 0) * 100), 0) / 100;
}
