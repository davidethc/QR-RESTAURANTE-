import { describe, expect, it } from "vitest";
import { hasQuickNote, toggleQuickNote } from "./quick-notes";

describe("notas rápidas", () => {
  it("agrega y quita sin borrar lo escrito a mano", () => {
    expect(toggleQuickNote("", "Sin sal")).toBe("Sin sal");
    expect(toggleQuickNote("término medio", "Sin sal")).toBe("término medio, Sin sal");
    expect(toggleQuickNote("término medio, Sin sal", "Sin sal")).toBe("término medio");
    expect(hasQuickNote("sin sal , extra limón", "Sin sal")).toBe(true);
    expect(hasQuickNote("sin salsa", "Sin sal")).toBe(false);
  });
});
