import { describe, expect, it } from "vitest";
import { homePath, initialOf } from "./brand";

describe("marca y raíz del dominio", () => {
  it("la raíz va a donde diga HOME_PATH, si es una ruta interna", () => {
    expect(homePath("/today?entrada=1")).toBe("/today?entrada=1");
    expect(homePath(undefined)).toBe("/r/omm-siri");
    expect(homePath("")).toBe("/r/omm-siri");
    expect(homePath("https://otro.com")).toBe("/r/omm-siri");
    expect(homePath("//otro.com")).toBe("/r/omm-siri");
  });
  it("la inicial del logo sale del nombre", () => {
    expect(initialOf("Raíces, Carnes y Mariscos")).toBe("R");
    expect(initialOf("  ")).toBe("?");
  });
});
