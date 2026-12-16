import { normalizeText } from "@/lib/utils";

/**
 * Which drawn icon each dish and category of the menu gets, and the color
 * family ("tone") of its category.
 *
 * Resolved from the names, never from ids: the owner creates and renames
 * dishes from the panel, and a new "Ceviche de concha" must get a sea icon
 * without anyone touching code. A dish whose name says two things
 * ("Medio cuy y costilla", "Brownie con helado") gets a main icon and a
 * small badge for the second one. Nothing matched: the category's icon.
 */

export type DishIconKey =
  | "campfire"
  | "bird"
  | "bowlSteam"
  | "cookingPot"
  | "fire"
  | "flame"
  | "bone"
  | "cow"
  | "shrimp"
  | "fish"
  | "leaf"
  | "cheese"
  | "plantain"
  | "egg"
  | "bread"
  | "hamburger"
  | "pizza"
  | "orangeSlice"
  | "orange"
  | "cherries"
  | "flower"
  | "pintGlass"
  | "coffee"
  | "teaBag"
  | "drop"
  | "sparkle"
  | "wine"
  | "brandy"
  | "martini"
  | "champagne"
  | "beerBottle"
  | "grains"
  | "popcorn"
  | "bowlFood"
  | "cookie"
  | "cake"
  | "iceCream"
  | "popsicle"
  | "jar"
  | "forkKnife"
  | "balloon";

export type CartaTone = "brasa" | "tierra" | "huerta" | "mar" | "fresco" | "bar" | "dulce" | "kids" | "maiz";

/** Word-start match on the accent-free, lowercased name. */
const DISH_RULES: ReadonlyArray<readonly [RegExp, DishIconKey]> = (
  [
    ["cuy", "campfire"],
    ["gallina|pollo|pechug|alita|presa de pollo", "bird"],
    ["consome|caldo|sopa|locro|sancocho", "bowlSteam"],
    ["arveja|menestra|seco|estofado|guatita", "cookingPot"],
    ["cecina|chuleta|chancho|fritada|hornado", "fire"],
    ["costilla", "bone"],
    ["lomo|res\\b|carne|churrasco|bistec|apanado de res", "cow"],
    ["ceviche|camaron|langostino", "shrimp"],
    ["pescado|tilapia|trucha|corvina|mixto", "fish"],
    ["ensalada|cesar|vegetal", "leaf"],
    ["queso|quesillo", "cheese"],
    ["maduro|verde|patacon|chifle|guineo|platano|banana|bolon|tigrillo", "plantain"],
    ["huevo|tortilla de huevo|desayuno", "egg"],
    ["pan\\b|sanduche|sandwich|tostada", "bread"],
    ["hamburguesa|burger", "hamburger"],
    ["pizza", "pizza"],
    ["limonada|limon|maracuya|naranjilla", "orangeSlice"],
    ["jugo", "orange"],
    ["fresa|frutos rojos|mora", "cherries"],
    ["horchata|aromatica|hierba", "flower"],
    ["batido|gaseosa|cola\\b|soda|colada", "pintGlass"],
    ["cafe|capuchino|espresso|latte", "coffee"],
    ["te\\b|infusion", "teaBag"],
    ["agua", "drop"],
    ["con gas", "sparkle"],
    ["vino|sangria", "wine"],
    ["canelazo|aguardiente|ron\\b|whisky|licor", "brandy"],
    ["coctel|mojito|margarita|piña colada", "martini"],
    ["champan|espumante", "champagne"],
    ["cerveza|club\\b|pilsener", "beerBottle"],
    ["mote|choclo|humita|tamal", "grains"],
    ["tostado|canguil", "popcorn"],
    ["arroz|yuca|papa", "bowlFood"],
    ["brownie|galleta", "cookie"],
    ["cheesecake|torta|pastel|tres leches", "cake"],
    ["helado|copa", "iceCream"],
    ["paleta", "popsicle"],
    ["miel|honey", "jar"],
    ["flamead|hervido|bbq|parrilla|grill|brasa", "flame"],
  ] as const
).map(([words, key]) => [new RegExp(`(?:^|[^a-z0-9])(?:${normalizeText(words)})`), key] as const);

/** Category rules: [keywords, icon, tone]. Order matters: "Bebidas con alcohol" before "Bebidas". */
const CATEGORY_RULES: ReadonlyArray<readonly [RegExp, DishIconKey, CartaTone]> = (
  [
    ["alcohol|cerveza|vino|licor|coctel|bar\\b", "wine", "bar"],
    ["bebida|jugo|drink|cafe|refresco", "orangeSlice", "fresco"],
    ["postre|dulce|helado|pasteler", "iceCream", "dulce"],
    ["kid|nino|infantil", "balloon", "kids"],
    ["mar\\b|marisco|pescado|ceviche", "fish", "mar"],
    ["entrada|ensalada|piqueo|vegetal", "leaf", "huerta"],
    ["porcion|acompan|adicional|extra", "bowlFood", "maiz"],
    ["cerdo|chancho|costilla", "bone", "tierra"],
    ["tipico|cuy|brasa|parrilla|asado", "campfire", "brasa"],
    ["mixto|combo|fuerte|principal|almuerzo", "forkKnife", "brasa"],
    ["sopa|caldo", "bowlSteam", "tierra"],
    ["desayuno", "egg", "maiz"],
    ["pizza", "pizza", "brasa"],
  ] as const
).map(([words, icon, tone]) => [new RegExp(`(?:^|[^a-z0-9])(?:${normalizeText(words)})`), icon, tone] as const);

export function categoryLook(categoryName: string): { icon: DishIconKey; tone: CartaTone } {
  const name = normalizeText(categoryName);
  for (const [re, icon, tone] of CATEGORY_RULES) if (re.test(name)) return { icon, tone };
  return { icon: "forkKnife", tone: "tierra" };
}

export function dishIcons(dishName: string, categoryName: string): { main: DishIconKey; badge: DishIconKey | null } {
  const name = normalizeText(dishName);
  const hits: { at: number; key: DishIconKey }[] = [];
  for (const [re, key] of DISH_RULES) {
    const m = re.exec(name);
    if (m) hits.push({ at: m.index, key });
  }
  hits.sort((a, b) => a.at - b.at);
  const keys = [...new Set(hits.map((h) => h.key))];
  if (keys.length === 0) return { main: categoryLook(categoryName).icon, badge: null };
  return { main: keys[0], badge: keys[1] ?? null };
}
