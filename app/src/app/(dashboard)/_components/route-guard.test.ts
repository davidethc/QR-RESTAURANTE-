import { describe, expect, it } from "vitest";
import { resolvePanelRedirect } from "./route-guard";

// Reglas que antes cubría proxy.test.ts: ahora las aplica el layout.
describe("resolvePanelRedirect", () => {
  it.each([["WAITER", "/tables"], ["KITCHEN", "/kitchen"], ["ADMIN", "/today"]])(
    "entrada %s → %s sin conservar la marca de entrada",
    (role, expected) => {
      expect(resolvePanelRedirect({ role: "WAITER", roles: [role] }, "/today?entrada=1")).toBe(expected);
    }
  );
  it("niega URL directa antes de renderizar", () => {
    expect(resolvePanelRedirect({ role: "ADMIN", roles: ["KITCHEN"] }, "/menu?private=1")).toBe("/kitchen");
  });
  it("el mesero solo entra a mesas", () => {
    const member = { role: "WAITER", roles: ["WAITER"] };
    expect(resolvePanelRedirect(member, "/tables")).toBeNull();
    for (const path of ["/today", "/orders", "/cash", "/sales", "/reports", "/staff", "/settings", "/availability"]) {
      expect(resolvePanelRedirect(member, path)).toBe("/tables");
    }
  });
  it("cocina solo entra a su pantalla", () => {
    expect(resolvePanelRedirect({ role: "KITCHEN", roles: ["KITCHEN"] }, "/orders")).toBe("/kitchen");
    expect(resolvePanelRedirect({ role: "KITCHEN", roles: ["KITCHEN"] }, "/today")).toBe("/kitchen");
  });
  it("sin rol manda al login", () => {
    expect(resolvePanelRedirect({ role: "X", roles: [] }, "/orders")).toBe("/login");
  });
});
