import { describe, expect, it } from "vitest";
import { splitRestaurantName } from "./menu-header";

describe("nombre del restaurante en la carta", () => {
  it("lo que va después de la coma es el lema, como en el logo", () => {
    expect(splitRestaurantName("Raíces, Carnes y Mariscos")).toEqual({ title: "Raíces", tagline: "Carnes y Mariscos" });
  });
  it("sin coma, todo es título", () => {
    expect(splitRestaurantName("Omm Siri")).toEqual({ title: "Omm Siri", tagline: null });
    expect(splitRestaurantName("Raíces,")).toEqual({ title: "Raíces", tagline: null });
  });
});
