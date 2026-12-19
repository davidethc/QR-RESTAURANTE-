"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import Image from "next/image";
import { ArrowLeft, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { CategoryGlyph, Glyph } from "@/components/menu/dish-icon";
import { categoryLook } from "@/lib/dish-icons";
import { cn, formatPrice } from "@/lib/utils";
import { ProductCard, type ProductPromo } from "./product-card";
import type { PublicCategory, PublicProduct } from "@/types/menu";

/**
 * The customer menu in two levels, shared by the QR menu (`/r`) and the
 * digital menu (`/pedir`):
 *
 * 1. The carta: one tile per category, so sixty dishes never make one
 *    endless page.
 * 2. A category: only its dishes, each with its own icon. The phone's back
 *    gesture returns to the tiles, at the same scroll position.
 *
 * The open category lives in the URL (`?categoria=`), pushed with the
 * History API: Next keeps its own state on those entries, nothing is
 * fetched again, and a reload or a shared link opens the same category.
 */

const PARAM = "categoria";
const EVENT = "carta:categoria";

const pressable =
  "touch-manipulation [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

function readCategory() {
  return new URLSearchParams(window.location.search).get(PARAM);
}

function writeCategory(id: string | null, mode: "push" | "replace") {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set(PARAM, id);
  else url.searchParams.delete(PARAM);
  const next = `${url.pathname}${url.search}${url.hash}`;
  if (mode === "push") window.history.pushState(null, "", next);
  else window.history.replaceState(null, "", next);
  window.dispatchEvent(new Event(EVENT));
}

export function useCartaCategory(categoryIds: readonly string[]) {
  const raw = useSyncExternalStore(subscribe, readCategory, () => null);
  const openId = raw && categoryIds.includes(raw) ? raw : null;

  const pushed = useRef(false);
  const gridScroll = useRef(0);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const prevOpen = useRef<string | null>(null);

  // The carta restores its own scroll on "back"; the browser restoring a
  // position of its own on top of it landed the customer somewhere else.
  useEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    return () => {
      window.history.scrollRestoration = previous;
    };
  }, []);

  const open = useCallback(
    (id: string) => {
      if (openId === null) {
        gridScroll.current = window.scrollY;
        pushed.current = true;
        writeCategory(id, "push");
      } else {
        // Switching from one category to another replaces the entry, so
        // "back" always means "back to the carta", never a chain of pages.
        writeCategory(id, "replace");
      }
    },
    [openId]
  );

  const close = useCallback(() => {
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else {
      writeCategory(null, "replace");
    }
  }, []);

  // Opening shows the category from its top (below the restaurant header);
  // closing puts the carta back where the customer left it.
  useLayoutEffect(() => {
    if (openId === prevOpen.current) return;
    const wasOpen = prevOpen.current !== null;
    prevOpen.current = openId;
    if (openId) {
      const top = pageRef.current ? pageRef.current.getBoundingClientRect().top + window.scrollY : 0;
      window.scrollTo({ top: Math.max(0, top - 1), behavior: "instant" });
    } else if (wasOpen) {
      window.scrollTo({ top: gridScroll.current, behavior: "instant" });
    }
  }, [openId]);

  return { openId, open, close, pageRef };
}

/** Sticky search over the carta. */
export function CartaSearchBar({
  query,
  onQueryChange,
  placeholder,
  label,
}: {
  query: string;
  onQueryChange: (q: string) => void;
  placeholder: string;
  label: string;
}) {
  return (
    <div className="sticky top-0 z-10 border-b border-border/70 bg-background/95 backdrop-blur-md">
      <div className="relative mx-auto w-full max-w-3xl px-4 py-3">
        <Search aria-hidden className="pointer-events-none absolute left-8 top-1/2 size-[18px] -translate-y-1/2 text-primary" />
        <Input
          enterKeyHint="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={placeholder}
          aria-label={label}
          className="neu-inset h-12 rounded-xl border-border bg-card pl-11 pr-11 text-body-lg placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30"
        />
        {query && (
          <button
            type="button"
            onClick={() => onQueryChange("")}
            aria-label="Borrar búsqueda"
            className={cn(
              "absolute right-5 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary",
              pressable
            )}
          >
            <X aria-hidden className="size-4" strokeWidth={2.5} />
          </button>
        )}
      </div>
    </div>
  );
}

function fromPrice(products: readonly PublicProduct[]) {
  const prices = products.filter((p) => p.available).map((p) => p.price);
  return prices.length > 0 ? Math.min(...prices) : null;
}

/**
 * A category's photo: its featured dish with a photo, else its first dish
 * with one. Categories without photos keep their drawn tile.
 */
export function categoryCover(category: PublicCategory): string | null {
  const withPhoto = category.products.filter((p) => p.image_url);
  return (withPhoto.find((p) => p.featured) ?? withPhoto[0])?.image_url ?? null;
}

function countLabel(n: number, categoryName: string) {
  const { tone } = categoryLook(categoryName);
  const drinks = tone === "fresco" || tone === "bar";
  return `${n} ${drinks ? (n === 1 ? "bebida" : "bebidas") : n === 1 ? "plato" : "platos"}`;
}

/**
 * The carta: a tile per category. With a photo, the dish fills the tile
 * under a dark fade and the name sits on it; without one, its icon large
 * and cropped by the corner on the category's tone. The first category
 * (the house's signature) and, when the count is odd, the last one take the
 * full width, so the grid never ends on a hole.
 */
export function CategoryGrid({
  categories,
  onOpen,
  title,
}: {
  categories: PublicCategory[];
  onOpen: (id: string) => void;
  title: string;
}) {
  const total = categories.reduce((n, c) => n + c.products.length, 0);
  const lastWide = categories.length > 1 && (categories.length - 1) % 2 === 1;

  return (
    <section aria-labelledby="carta-title" className="flex flex-col gap-3 px-4">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h2 id="carta-title" className="font-display text-title font-bold text-foreground">
          {title}
        </h2>
        <p className="text-meta text-muted-foreground tabular-nums">
          {categories.length} categorías · {total} platos
        </p>
      </div>
      <nav aria-label="Categorías">
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {categories.map((category, i) => {
            const wide = i === 0 || (lastWide && i === categories.length - 1);
            const { tone } = categoryLook(category.name);
            const from = fromPrice(category.products);
            const soldOut = category.products.every((p) => !p.available);
            const cover = categoryCover(category);
            const meta = (
              <>
                {countLabel(category.products.length, category.name)}
                {soldOut ? " · agotado hoy" : from !== null && <> · desde {formatPrice(from)}</>}
              </>
            );
            if (cover) {
              return (
                <li key={category.id} className={cn(wide && "col-span-2 md:col-span-3")}>
                  <button
                    type="button"
                    onClick={() => onOpen(category.id)}
                    className={cn(
                      "group relative isolate flex w-full flex-col justify-end overflow-hidden rounded-[22px] bg-primary-dark p-4 text-left text-white transition-transform duration-150 ease-out active:scale-[0.97] motion-reduce:transition-none",
                      wide ? "min-h-[11.5rem] md:min-h-[13rem]" : "aspect-square md:aspect-[5/4]",
                      pressable
                    )}
                  >
                    <Image
                      src={cover}
                      alt=""
                      fill
                      sizes={wide ? "(max-width: 768px) 100vw, 768px" : "(max-width: 768px) 50vw, 256px"}
                      loading={i < 3 ? "eager" : "lazy"}
                      className={cn(
                        "-z-20 object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04] motion-reduce:transition-none",
                        soldOut && "grayscale"
                      )}
                    />
                    <span
                      aria-hidden
                      className="absolute inset-0 -z-10 bg-gradient-to-t from-black/80 via-black/35 to-black/0"
                    />
                    <span
                      className={cn(
                        "font-display font-bold leading-[1.1] text-balance [text-shadow:0_1px_12px_rgb(0_0_0/0.45)]",
                        wide ? "max-w-[80%] text-title-lg" : "text-title-sm"
                      )}
                    >
                      {category.name}
                    </span>
                    {wide && category.description && (
                      <span className="mt-1 max-w-[80%] text-meta leading-snug text-white/85 line-clamp-2">
                        {category.description}
                      </span>
                    )}
                    <span className="mt-1.5 text-meta font-semibold tabular-nums text-white/90">{meta}</span>
                  </button>
                </li>
              );
            }
            return (
              <li key={category.id} className={cn(wide && "col-span-2 md:col-span-3")}>
                <button
                  type="button"
                  onClick={() => onOpen(category.id)}
                  className={cn(
                    `carta-tone-${tone}`,
                    "group relative isolate flex w-full flex-col overflow-hidden rounded-[22px] bg-[var(--tone-bg)] p-4 text-left transition-transform duration-150 ease-out active:scale-[0.97] motion-reduce:transition-none",
                    wide ? "min-h-[9.5rem] md:min-h-[10.5rem]" : "aspect-square md:aspect-[5/4]",
                    pressable
                  )}
                >
                  <CategoryGlyph
                    name={category.name}
                    className={cn(
                      "absolute -z-10 text-[var(--tone-ink)] transition-transform duration-300 ease-out group-hover:-rotate-6",
                      wide ? "-bottom-6 right-2 size-40" : "-bottom-2.5 -right-2.5 size-[5.5rem] md:size-28"
                    )}
                  />
                  <span
                    className={cn(
                      "font-display font-bold leading-[1.1] text-foreground text-balance",
                      wide ? "max-w-[62%] text-title-lg" : "pr-2 text-title-sm"
                    )}
                  >
                    {category.name}
                  </span>
                  {wide && category.description && (
                    <span className="mt-1.5 max-w-[58%] text-meta leading-snug text-foreground/75 line-clamp-2">
                      {category.description}
                    </span>
                  )}
                  <span className="mt-2 text-meta font-semibold tabular-nums text-[var(--tone-ink)]">{meta}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </section>
  );
}

/**
 * One category: a bar with "Carta" (back) and the other categories to jump
 * sideways, a header in the category's tone, and its dishes.
 */
export function CategoryPage({
  category,
  categories,
  pageRef,
  onBack,
  onSwitch,
  onSelectProduct,
  cartQuantities,
  promos,
}: {
  category: PublicCategory;
  categories: PublicCategory[];
  pageRef: React.RefObject<HTMLDivElement | null>;
  onBack: () => void;
  onSwitch: (id: string) => void;
  onSelectProduct: (product: PublicProduct) => void;
  cartQuantities: Record<string, number>;
  promos?: Record<string, ProductPromo>;
}) {
  const { tone } = categoryLook(category.name);
  const cover = categoryCover(category);
  const stripRef = useRef<HTMLElement | null>(null);

  // Keep the current chip in view when arriving or switching. Only the
  // strip scrolls: scrollIntoView would also nudge the page sideways.
  useEffect(() => {
    const strip = stripRef.current;
    const chip = strip?.querySelector<HTMLElement>("[aria-current='page']");
    if (strip && chip) {
      strip.scrollLeft = chip.offsetLeft - strip.offsetLeft - (strip.clientWidth - chip.offsetWidth) / 2;
    }
  }, [category.id]);

  return (
    <div ref={pageRef} className="flex flex-col overflow-x-clip">
      <div className="sticky top-0 z-10 border-b border-border/70 bg-background/95 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-2 py-2.5 pl-4">
          <button
            type="button"
            onClick={onBack}
            className={cn(
              "flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-foreground pl-3 pr-4 text-body-sm font-semibold text-background active:scale-95",
              pressable
            )}
          >
            <ArrowLeft aria-hidden className="size-[18px]" strokeWidth={2.5} />
            Carta
          </button>
          <nav
            ref={stripRef}
            aria-label="Otras categorías"
            className="no-scrollbar flex min-w-0 flex-1 gap-1.5 overflow-x-auto scroll-px-3 pr-4"
          >
            {categories.map((c) => {
              const current = c.id === category.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => !current && onSwitch(c.id)}
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    `carta-tone-${categoryLook(c.name).tone}`,
                    "flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-body-sm font-semibold",
                    current
                      ? "bg-[var(--tone-bg)] text-foreground ring-1 ring-[var(--tone-ink)]/30"
                      : "text-muted-foreground hover:text-foreground",
                    pressable
                  )}
                >
                  <CategoryGlyph name={c.name} className="size-5 text-[var(--tone-ink)]" />
                  {c.name}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      <div key={category.id} className="carta-enter mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 pt-4">
        {cover ? (
          <header className="relative isolate flex min-h-[12.5rem] flex-col justify-end overflow-hidden rounded-[24px] bg-primary-dark px-5 pb-5 pt-16 text-white">
            <Image
              src={cover}
              alt=""
              fill
              loading="eager"
              sizes="(max-width: 768px) 100vw, 768px"
              className="-z-20 object-cover"
            />
            <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/80 via-black/40 to-black/0" />
            <h2 className="max-w-[85%] font-display text-title-lg font-bold leading-[1.1] text-balance [text-shadow:0_1px_12px_rgb(0_0_0/0.45)]">
              {category.name}
            </h2>
            {category.description && (
              <p className="mt-2 max-w-[85%] text-body-sm leading-snug text-white/85">{category.description}</p>
            )}
            <p className="mt-3 text-meta font-semibold tabular-nums text-white/90">
              {countLabel(category.products.length, category.name)}
            </p>
          </header>
        ) : (
          <header
            className={cn(
              `carta-tone-${tone}`,
              "relative isolate overflow-hidden rounded-[24px] bg-[var(--tone-bg)] px-5 pb-5 pt-6"
            )}
          >
            <CategoryGlyph name={category.name} className="absolute -right-5 -top-3 -z-10 size-40 text-[var(--tone-ink)]" />
            <h2 className="max-w-[70%] font-display text-title-lg font-bold leading-[1.1] text-foreground text-balance">
              {category.name}
            </h2>
            {category.description && (
              <p className="mt-2 max-w-[68%] text-body-sm leading-snug text-foreground/80">{category.description}</p>
            )}
            <p className="mt-3 text-meta font-semibold tabular-nums text-[var(--tone-ink)]">
              {countLabel(category.products.length, category.name)}
            </p>
          </header>
        )}

        <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-card">
          {category.products.map((product) => (
            <li key={product.id}>
              <ProductCard
                product={product}
                iconCategory={category.name}
                promo={promos?.[product.id]}
                onSelect={onSelectProduct}
                quantityInCart={cartQuantities[product.id] ?? 0}
              />
            </li>
          ))}
        </ul>

        {categories.length > 1 && <NextCategory category={category} categories={categories} onSwitch={onSwitch} />}
      </div>
    </div>
  );
}

/** At the end of a category, the next one: the menu reads like turning a page. */
function NextCategory({
  category,
  categories,
  onSwitch,
}: {
  category: PublicCategory;
  categories: PublicCategory[];
  onSwitch: (id: string) => void;
}) {
  const at = categories.findIndex((c) => c.id === category.id);
  const next = categories[(at + 1) % categories.length];
  const { tone } = categoryLook(next.name);
  return (
    <button
      type="button"
      onClick={() => onSwitch(next.id)}
      className={cn(
        `carta-tone-${tone}`,
        "flex items-center gap-3 rounded-[20px] border border-dashed border-[var(--tone-ink)]/35 px-4 py-3.5 text-left active:scale-[0.98]",
        pressable
      )}
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[var(--tone-bg)] text-[var(--tone-ink)]">
        <Glyph icon={categoryLook(next.name).icon} className="size-6" />
      </span>
      <span className="min-w-0 flex-1 truncate text-body">
        <span className="text-muted-foreground">Sigue con </span>
        <span className="font-display font-bold text-foreground">{next.name}</span>
      </span>
      <ArrowLeft aria-hidden className="size-5 rotate-180 text-[var(--tone-ink)]" strokeWidth={2.5} />
    </button>
  );
}
