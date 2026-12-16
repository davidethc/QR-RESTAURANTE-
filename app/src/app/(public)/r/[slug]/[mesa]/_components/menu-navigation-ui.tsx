"use client";

import { SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProductCard, type ProductPromo } from "./product-card";
import type { MenuSearchResult } from "./use-menu-search";
import type { PublicProduct } from "@/types/menu";

/** Search results of the customer menu (shared by `/r` and `/pedir`), or the empty state with a way back. */
export function MenuSearchResults({
  query,
  results,
  onClear,
  onSelectProduct,
  cartQuantities,
  promos,
  emptyAction,
}: {
  query: string;
  results: readonly MenuSearchResult[];
  onClear: () => void;
  onSelectProduct: (product: PublicProduct) => void;
  cartQuantities: Record<string, number>;
  promos?: Record<string, ProductPromo>;
  emptyAction: string;
}) {
  if (results.length === 0) {
    return (
      <div className="px-4">
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-card px-6 py-10 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-secondary text-muted-foreground">
            <SearchX aria-hidden className="size-6" />
          </span>
          <p className="text-body font-semibold text-foreground">No encontramos &ldquo;{query}&rdquo;</p>
          <p className="text-body-sm text-muted-foreground">Prueba con otra palabra o mira todo.</p>
          <Button type="button" variant="outline" onClick={onClear} className="mt-1 h-11 rounded-xl px-5 text-body">
            {emptyAction}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <section className="flex flex-col gap-3 px-4">
      {/* Results have no category heading; without this the restaurant h1
          jumps straight to each dish's h3. */}
      <h2 className="text-body-sm font-semibold text-muted-foreground" aria-live="polite">
        {results.length} {results.length === 1 ? "resultado" : "resultados"}
      </h2>
      <div className="flex flex-col divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-card">
        {results.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            categoryName={product.categoryName}
            iconCategory={product.categoryName}
            promo={promos?.[product.id]}
            onSelect={onSelectProduct}
            quantityInCart={cartQuantities[product.id] ?? 0}
          />
        ))}
      </div>
    </section>
  );
}
