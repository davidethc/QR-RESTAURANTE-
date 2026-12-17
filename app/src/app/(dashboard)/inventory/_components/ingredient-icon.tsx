import { CakeSlice, Carrot, CupSoda, Drumstick, Fish, Package, Wheat, type LucideIcon } from "lucide-react";
import { toneSoft, type PosTone } from "@/components/shared/pos-tone";
import { STOCK_LEVEL_LABEL, type StockLevel } from "@/lib/inventory";
import { cn } from "@/lib/utils";
import type { IngredientCategory } from "@/types/inventory";

export const CATEGORY_ICON: Record<IngredientCategory, LucideIcon> = {
  carnes: Drumstick,
  mariscos: Fish,
  bebidas: CupSoda,
  verduras: Carrot,
  postres: CakeSlice,
  abarrotes: Wheat,
  otros: Package,
};

export const LEVEL_TONE: Record<StockLevel, PosTone> = { out: "money-out", low: "attention", ok: "neutral" };

export function IngredientIcon({
  category,
  tone = "neutral",
  className,
}: {
  category: IngredientCategory;
  tone?: PosTone;
  className?: string;
}) {
  const Icon = CATEGORY_ICON[category];
  return (
    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-control border", toneSoft[tone], className)}>
      <Icon className="size-5" aria-hidden />
    </span>
  );
}

export function LevelChip({ level }: { level: StockLevel }) {
  if (level === "ok") return null;
  return (
    <span className={cn("inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-caption font-semibold", toneSoft[LEVEL_TONE[level]])}>
      {STOCK_LEVEL_LABEL[level]}
    </span>
  );
}
