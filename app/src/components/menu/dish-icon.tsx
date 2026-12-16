import type { ComponentType } from "react";
import {
  Balloon,
  BeerBottle,
  Bird,
  Bone,
  BowlFood,
  BowlSteam,
  Brandy,
  Bread,
  Cake,
  Campfire,
  Champagne,
  Cheese,
  Cherries,
  Coffee,
  Cookie,
  CookingPot,
  Cow,
  Drop,
  Egg,
  Fire,
  Fish,
  Flame,
  Flower,
  ForkKnife,
  Grains,
  Hamburger,
  IceCream,
  Jar,
  Leaf,
  Martini,
  Orange,
  OrangeSlice,
  PintGlass,
  Pizza,
  Popcorn,
  Popsicle,
  Shrimp,
  Sparkle,
  TeaBag,
  Wine,
} from "@phosphor-icons/react/dist/ssr";
import { categoryLook, dishIcons, type DishIconKey } from "@/lib/dish-icons";
import { cn } from "@/lib/utils";

type GlyphProps = { className?: string; weight?: "duotone" | "bold" | "regular" | "fill" };

/**
 * Plantain (verde, maduro, patacones, chifles): Phosphor has no banana, and
 * half of a Loja menu is plantain. Drawn on Phosphor's own grid (256, 16px
 * stroke, round joins, 20% duotone fill) so it sits with the rest.
 */
function Plantain({ className, weight = "duotone" }: GlyphProps) {
  const d = "M68,60c-10,86,44,150,140,142c9-1,11-12,3-15C138,160,100,118,92,60Z";
  return (
    <svg viewBox="0 0 256 256" fill="currentColor" className={className} aria-hidden>
      {weight === "duotone" && <path d={d} opacity="0.2" />}
      <path d={d} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="16" />
      <path d="M80,60l-3-26" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="16" />
    </svg>
  );
}

const GLYPHS: Record<DishIconKey, ComponentType<GlyphProps>> = {
  campfire: Campfire,
  bird: Bird,
  bowlSteam: BowlSteam,
  cookingPot: CookingPot,
  fire: Fire,
  flame: Flame,
  bone: Bone,
  cow: Cow,
  shrimp: Shrimp,
  fish: Fish,
  leaf: Leaf,
  cheese: Cheese,
  plantain: Plantain,
  egg: Egg,
  bread: Bread,
  hamburger: Hamburger,
  pizza: Pizza,
  orangeSlice: OrangeSlice,
  orange: Orange,
  cherries: Cherries,
  flower: Flower,
  pintGlass: PintGlass,
  coffee: Coffee,
  teaBag: TeaBag,
  drop: Drop,
  sparkle: Sparkle,
  wine: Wine,
  brandy: Brandy,
  martini: Martini,
  champagne: Champagne,
  beerBottle: BeerBottle,
  grains: Grains,
  popcorn: Popcorn,
  bowlFood: BowlFood,
  cookie: Cookie,
  cake: Cake,
  iceCream: IceCream,
  popsicle: Popsicle,
  jar: Jar,
  forkKnife: ForkKnife,
  balloon: Balloon,
};

/** One icon of the menu set (Phosphor, duotone by default). */
export function Glyph({ icon, className, weight = "duotone" }: { icon: DishIconKey } & GlyphProps) {
  const Component = GLYPHS[icon];
  return <Component weight={weight} className={className} aria-hidden />;
}

/** A category's own icon, in its tone's ink. */
export function CategoryGlyph({ name, className }: { name: string; className?: string }) {
  return <Glyph icon={categoryLook(name).icon} className={className} />;
}

/**
 * The mark of a dish with no photo: its icon on its category's tone, plus a
 * small badge when the name says two things ("Medio cuy y costilla").
 */
export function DishMark({
  name,
  category,
  className,
  muted = false,
  size = "md",
}: {
  name: string;
  category: string;
  className?: string;
  muted?: boolean;
  /** sm: the waiter's tiles, where the name is what matters. */
  size?: "sm" | "md";
}) {
  const { main, badge } = dishIcons(name, category);
  const { tone } = categoryLook(category);
  return (
    <span
      aria-hidden
      className={cn(
        `carta-tone-${tone}`,
        "relative flex shrink-0 items-center justify-center bg-[var(--tone-bg)] text-[var(--tone-ink)]",
        size === "md" ? "size-14 rounded-2xl" : "size-10 rounded-xl",
        muted && "opacity-55 grayscale",
        className
      )}
    >
      <Glyph icon={main} className={size === "md" ? "size-8" : "size-6"} />
      {badge && (
        <span
          className={cn(
            "absolute flex items-center justify-center rounded-full bg-card text-[var(--tone-ink)] shadow-[0_2px_6px_-1px_rgb(60_40_20/0.25)]",
            size === "md" ? "-bottom-1.5 -right-1.5 size-7" : "-bottom-1 -right-1 size-5"
          )}
        >
          <Glyph icon={badge} className={size === "md" ? "size-[18px]" : "size-3.5"} />
        </span>
      )}
    </span>
  );
}
