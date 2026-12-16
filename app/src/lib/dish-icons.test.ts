import { describe, expect, it } from "vitest";
import { categoryLook, dishIcons } from "./dish-icons";

describe("ícono de cada plato", () => {
  it.each([
    ["Cuy entero", "Rincón típico", "campfire", null],
    ["Gallina cuyada 1/4", "Rincón típico", "bird", "campfire"],
    ["Arveja con guineo", "Rincón típico", "cookingPot", "plantain"],
    ["Medio cuy y costilla", "Mixtos", "campfire", "bone"],
    ["Costilla BBQ", "Cerdo a la brasa", "bone", "flame"],
    ["Ensalada César con camarones", "Entradas", "leaf", "shrimp"],
    ["Ceviche mixto Raíces", "Rincón del mar", "shrimp", "fish"],
    ["Agua con gas", "Bebidas", "drop", "sparkle"],
    ["Agua sin gas", "Bebidas", "drop", null],
    ["Jugo de temporada", "Bebidas", "orange", null],
    ["Vino hervido copa", "Bebidas con alcohol", "wine", "flame"],
    ["Cheesecake de frutos rojos", "Postres", "cake", "cherries"],
    ["Brownie con helado", "Postres", "cookie", "iceCream"],
    ["Miel con quesillo", "Postres", "jar", "cheese"],
    ["Tostado", "Porciones", "popcorn", null],
  ])("%s → %s", (dish, category, main, badge) => {
    expect(dishIcons(dish, category)).toEqual({ main, badge });
  });

  it("sin palabra conocida usa el ícono de su categoría", () => {
    expect(dishIcons("Especial de la casa", "Postres")).toEqual({ main: "iceCream", badge: null });
  });

  it("las bebidas con alcohol no caen en bebidas", () => {
    expect(categoryLook("Bebidas con alcohol")).toEqual({ icon: "wine", tone: "bar" });
    expect(categoryLook("Bebidas")).toEqual({ icon: "orangeSlice", tone: "fresco" });
    expect(categoryLook("Rincón del mar").tone).toBe("mar");
    expect(categoryLook("Algo nuevo")).toEqual({ icon: "forkKnife", tone: "tierra" });
  });
});
