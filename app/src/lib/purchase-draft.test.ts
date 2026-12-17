import { describe, expect, it } from "vitest";
import { purchaseLine, purchaseTotal } from "./purchase-draft";

const draft = (change: object) => ({ ingredientId: "a", quantity: "1", cost: "1", inPacks: false, ...change });

describe("purchaseLine", () => {
  it("lee cantidades con coma, fracción y costo en centavos", () => {
    expect(purchaseLine(draft({ quantity: "2,5", cost: "7,25" }), undefined)).toEqual({ quantity: 2.5, cost: 7.25 });
    expect(purchaseLine(draft({ quantity: "1/2", cost: "1.200,50" }), undefined)).toEqual({ quantity: 0.5, cost: 1200.5 });
  });

  it("convierte jabas a la medida del insumo", () => {
    expect(purchaseLine(draft({ quantity: "2", cost: "48", inPacks: true }), { pack_size: 24 })).toEqual({ quantity: 48, cost: 48 });
  });

  it("marca lo que falta: cantidad cero o vacía, costo vacío. Gratis (0) sí vale", () => {
    expect(purchaseLine(draft({ quantity: "0" }), undefined).quantity).toBeNull();
    expect(purchaseLine(draft({ quantity: "" }), undefined).quantity).toBeNull();
    expect(purchaseLine(draft({ cost: "" }), undefined).cost).toBeNull();
    expect(purchaseLine(draft({ cost: "0" }), undefined).cost).toBe(0);
  });
});

describe("purchaseTotal", () => {
  it("suma en centavos, sin errores de redondeo", () => {
    expect(purchaseTotal([{ cost: 0.1 }, { cost: 0.2 }, { cost: null }])).toBe(0.3);
  });
});
