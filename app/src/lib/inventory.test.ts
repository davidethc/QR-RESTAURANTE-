import { describe, expect, it } from "vitest";
import {
  compatibleUnits, convertQuantity, daysLeftLabel, formatDay, formatQuantity, marginPercent, parseMoney, parseQuantity,
  quantityToText, recipeCost, stockLevel, stockValue,
} from "./inventory";
import { isComplete, quantityInName, suggestIngredients, suggestRecipe } from "./inventory-suggest";

const norm = (s: string) => s.replace(/\s/g, " ");
const dish = (name: string, category = "Platos") => ({ variant_id: `v-${name}`, name, variant_name: null, category });

describe("cantidades", () => {
  it.each([
    ["12", 12], ["2,5", 2.5], ["2.5", 2.5], ["1/2", 0.5], ["1 1/2", 1.5], ["½", 0.5], ["2 ¼", 2.25], ["2½", 2.5],
    [" 0,125 ", 0.125], ["", null], ["abc", null], ["1/0", null], ["-3", null], ["1,2,3", null],
  ])("lee %j", (text, value) => expect(parseQuantity(text)).toBe(value));

  it.each([
    ["1200", 1200], ["1.200", 1200], ["1,200", 1200], ["1.200,50", 1200.5], ["1,200.5", 1200.5], ["$ 35", 35],
    ["36,50", 36.5], ["7.25", 7.25], ["0,125", 0.13], ["12.500.000", 12500000], ["1.200.50", null], ["abc", null], ["", null],
  ])("lee el dinero %j", (text, value) => expect(parseMoney(text)).toBe(value));

  it("escribe fracciones y medidas como se dicen", () => {
    expect(formatQuantity(0.5, "unit")).toBe("½ unidad");
    expect(formatQuantity(1, "unit")).toBe("1 unidad");
    expect(norm(formatQuantity(2.5, "lb"))).toBe("2 ½ libras");
    expect(formatQuantity(0, "lb")).toBe("0 libras");
    expect(norm(formatQuantity(-1.25, "lb", "short"))).toBe("−1 ¼ lb");
    expect(formatQuantity(0.333, "kg", "short")).toBe("0,33 kg");
  });

  it("lo que se escribe se vuelve a leer igual", () => {
    for (const n of [0.5, 2.25, 12, 0.3333]) expect(parseQuantity(quantityToText(n))).toBe(n);
  });

  it("convierte entre medidas compatibles", () => {
    expect(convertQuantity(8, "oz", "lb")).toBeCloseTo(0.5, 6);
    expect(convertQuantity(250, "ml", "l")).toBe(0.25);
    expect(compatibleUnits("lb")).toEqual(["lb", "kg", "g", "oz"]);
    expect(compatibleUnits("unit")).toEqual(["unit"]);
  });
});

describe("stock y costos", () => {
  it("avisa cuando queda poco o se acabó", () => {
    expect(stockLevel({ stock_qty: 0, min_stock: 0 })).toBe("out");
    expect(stockLevel({ stock_qty: -1, min_stock: 2 })).toBe("out");
    expect(stockLevel({ stock_qty: 2, min_stock: 2 })).toBe("low");
    expect(stockLevel({ stock_qty: 3, min_stock: 2 })).toBe("ok");
  });

  it("dice para cuántos días alcanza", () => {
    expect(daysLeftLabel({ stock_qty: 6, daily_use: 2 })).toBe("Alcanza para 3 días");
    expect(daysLeftLabel({ stock_qty: 1, daily_use: 2 })).toBe("Alcanza para hoy");
    expect(daysLeftLabel({ stock_qty: 6, daily_use: 0 })).toBeNull();
  });

  it("lo negativo no resta valor", () => {
    expect(stockValue([{ stock_qty: 2, avg_cost: 8 }, { stock_qty: -5, avg_cost: 3 }])).toBe(16);
  });

  it("costo del plato, y avisa si falta alguno", () => {
    const costs = new Map([["a", { avg_cost: 8 }], ["b", { avg_cost: 0 }]]);
    expect(recipeCost([{ ingredient_id: "a", stock_quantity: 0.5 }], costs)).toEqual({ cost: 4, incomplete: false });
    expect(recipeCost([{ ingredient_id: "b", stock_quantity: 1 }], costs).incomplete).toBe(true);
    expect(marginPercent(10, 4)).toBe(60);
    expect(marginPercent(0, 4)).toBeNull();
  });

  it("la fecha no se corre de día", () => expect(formatDay("2026-12-17")).toBe("17 dic"));
});

describe("sugerencias desde la carta", () => {
  const CUY = /\bcuy(es)?\b/;
  const GALLINA = /\bgallinas?\b/;

  it.each([
    ["1/2 Cuy", CUY, 0.5], ["1/8 Cuy", CUY, 0.125], ["Cuy entero", CUY, 1], ["Gallina cuyada 1/4", GALLINA, 0.25],
    ["Medio cuy y 1/4 de gallina cuyada", CUY, 0.5], ["Medio cuy y 1/4 de gallina cuyada", GALLINA, 0.25],
    ["Medio cuy y presa de gallina", GALLINA, null], ["Presa de cuy y costilla BBQ", CUY, null],
  ])("%s", (name, match, expected) => expect(quantityInName(name, match)).toBe(expected));

  it("propone lo caro y las bebidas cerradas, no el arroz ni los jugos", () => {
    const names = suggestIngredients([
      dish("1/2 Cuy"), dish("Medio cuy y cecina"), dish("Gallina cuyada 1/4"), dish("Cerveza Club 1000 ml"), dish("Agua sin gas"),
      dish("Arroz"), dish("Jugo de temporada"), dish("Canelazo jarra"), dish("Ensalada César con camarones"), dish("Pechuguines"), dish("Pollo al grill"),
    ]);
    expect(names.map((n) => n.name)).toEqual([
      "Cuy", "Cecina", "Gallina", "Cerveza Club 1000 ml", "Agua sin gas", "Camarón", "Pechuga de pollo", "Pollo",
    ]);
    expect(names[0].dishes).toHaveLength(2);
    expect(names[3].variantId).toBe("v-Cerveza Club 1000 ml");
  });

  const stock = [
    { id: "cuy", name: "Cuy", unit: "unit" as const },
    { id: "gallina", name: "Gallina", unit: "unit" as const },
    { id: "cecina", name: "Cecina", unit: "lb" as const },
    { id: "club", name: "Cerveza Club 1000 ml", unit: "unit" as const },
  ];

  it("arma la receta cuando el nombre lo dice todo", () => {
    const s = suggestRecipe(dish("Medio cuy y 1/4 de gallina cuyada"), stock);
    expect(s).toEqual({ kind: "recipe", items: [
      { ingredientId: "cuy", quantity: 0.5, unit: "unit" },
      { ingredientId: "gallina", quantity: 0.25, unit: "unit" },
    ] });
    expect(isComplete(s)).toBe(true);
    expect(suggestRecipe(dish("Cerveza Club 1000 ml"), stock)).toEqual({ kind: "recipe", items: [{ ingredientId: "club", quantity: 1, unit: "unit" }] });
  });

  it("deja la cantidad vacía cuando no se sabe, y 'no descuenta' lo demás", () => {
    const s = suggestRecipe(dish("1/2 Cecina"), stock);
    expect(s).toEqual({ kind: "recipe", items: [{ ingredientId: "cecina", quantity: null, unit: "lb" }] });
    expect(isComplete(s)).toBe(false);
    expect(suggestRecipe(dish("Arroz"), stock)).toEqual({ kind: "none" });
    // El ceviche no se puede pasar como "no descuenta": pregunta cuánto marisco lleva.
    const shrimp = [{ id: "cam", name: "Camarón", unit: "lb" as const }, { id: "pes", name: "Pescado", unit: "lb" as const }];
    expect(suggestRecipe(dish("Ceviche ecuatoriano"), shrimp)).toEqual({ kind: "recipe", items: [{ ingredientId: "cam", quantity: null, unit: "lb" }] });
    expect(suggestRecipe(dish("Ceviche mixto Raíces"), shrimp)).toMatchObject({ items: [{ ingredientId: "cam" }, { ingredientId: "pes" }] });
    expect(suggestRecipe(dish("Ceviche de pescado"), shrimp)).toMatchObject({ items: [{ ingredientId: "pes" }] });
    // Sin el insumo creado, no hay nada que descontar.
    expect(suggestRecipe(dish("Ceviche de camarón"), stock)).toEqual({ kind: "none" });
  });
});
