"use client";

import { memo } from "react";
import { getCategoryIcon } from "@/lib/category-icons";
import { ProductCard, type ProductPromo } from "./product-card";
import type { PublicCategory, PublicProduct } from "@/types/menu";

interface CategorySectionProps {
  category: PublicCategory;
  sectionRef: (el: HTMLElement | null) => void;
  onSelectProduct: (product: PublicProduct) => void;
  cartQuantities: Record<string, number>;
  promos?: Record<string, ProductPromo>;
}

function dishCount(n: number) {
  return `${n} ${n === 1 ? "plato" : "platos"}`;
}

/**
 * One category of the menu: its heading (with the category's own note, such
 * as "Todos los mixtos incluyen…") and every dish as a row with name,
 * description and price, one under the other. Nothing to open and nothing
 * to swipe: the chips at the top jump to any category.
 *
 * Rows show a photo box only when the category has photos; a menu without
 * photos reads as a clean printed menu instead of a wall of repeated emoji.
 *
 * Memoized: the scroll-spy and the search box re-render the menu often, and
 * none of that changes a section.
 */
function CategorySectionBase({ category, sectionRef, onSelectProduct, cartQuantities, promos }: CategorySectionProps) {
  const icon = getCategoryIcon(category.name);
  const hasPhotos = category.products.some((p) => p.image_url);
  const soldOut = category.products.filter((p) => !p.available).length;
  const headingId = `cat-title-${category.id}`;

  return (
    <section
      ref={sectionRef}
      id={`cat-${category.id}`}
      data-section-id={category.id}
      aria-labelledby={headingId}
      className="flex flex-col gap-3"
    >
      <div className="flex items-center gap-3 px-1">
        <span aria-hidden className="emoji-tile flex size-11 shrink-0 items-center justify-center rounded-xl text-title leading-none">
          <span className="emoji-3d">{icon}</span>
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 id={headingId} className="font-display break-words text-title font-bold leading-tight text-foreground">
            {category.name}
          </h2>
          {category.description && (
            <p className="text-meta leading-snug text-muted-foreground">{category.description}</p>
          )}
        </div>
        <span className="shrink-0 self-start rounded-full bg-secondary px-2.5 py-1 text-caption font-semibold tabular-nums text-muted-foreground">
          {dishCount(category.products.length)}
          {soldOut > 0 && <> · {soldOut} agotado{soldOut === 1 ? "" : "s"}</>}
        </span>
      </div>

      <div className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-card">
        {category.products.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            placeholderIcon={hasPhotos ? icon : undefined}
            promo={promos?.[product.id]}
            onSelect={onSelectProduct}
            quantityInCart={cartQuantities[product.id] ?? 0}
          />
        ))}
      </div>
    </section>
  );
}

export const CategorySection = memo(CategorySectionBase);
