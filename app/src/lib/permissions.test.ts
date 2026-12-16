import { describe, expect, it } from "vitest";
import { ROLE_PERMISSIONS, canAccessRoute, canHandleMoney, filterAllowedLinks, getEntryPath, getLandingPath, getRoles, getRouteRedirect, hasPermission, isManager, type Permission, type PermissionRole } from "./permissions";

const screens: Permission[] = ["home", "pos", "tables", "kitchen", "menu.manage", "cash.manage", "availability.edit", "digitalMenu.view", "printing.manage", "branch.edit", "orders.attend"];
const PANEL = ["/today", "/orders", "/tables", "/kitchen", "/menu", "/availability", "/cash", "/sales", "/customers", "/reports", "/staff", "/settings", "/settings/printing", "/settings/menu-digital", "/security"];

describe("tres roles: administrador, mesero y cocina", () => {
  it.each(["OWNER", "ADMIN"])("%s lo hace todo, caja incluida", (role) => {
    expect(screens.every((screen) => hasPermission(role, screen))).toBe(true);
    expect(PANEL.every((path) => canAccessRoute(role, path))).toBe(true);
    expect(isManager(role)).toBe(true);
    expect(canHandleMoney(role)).toBe(true);
    expect(getLandingPath(role)).toBe("/today");
  });
  it("el mesero solo toma pedidos en las mesas", () => {
    expect(PANEL.filter((path) => canAccessRoute("WAITER", path))).toEqual(["/tables"]);
    expect(canAccessRoute("WAITER", "/tables/abc/order")).toBe(true);
    expect(canHandleMoney("WAITER")).toBe(false);
    expect(getLandingPath("WAITER")).toBe("/tables");
  });
  it("cocina solo ve las comandas", () => {
    expect(PANEL.filter((path) => canAccessRoute("KITCHEN", path))).toEqual(["/kitchen"]);
    expect(getLandingPath("KITCHEN")).toBe("/kitchen");
  });
  it("los roles retirados no dan ningún permiso", () => {
    for (const role of ["CASHIER", "MEMBERS_ADMIN", "BRANCH_MANAGER", "MENU_MANAGER"]) {
      expect(getRoles([role])).toEqual([]);
      expect(screens.some((screen) => hasPermission([role], screen))).toBe(false);
      expect(getLandingPath([role])).toBe("/login");
    }
  });
  const roles = Object.keys(ROLE_PERMISSIONS).filter((role) => role !== "OWNER") as PermissionRole[];
  for (const first of roles) for (const second of roles) {
    it(`${first} + ${second}: unión exacta`, () => {
      for (const permission of [...screens, "sales.view", "reports.view", "members.manageAdmins"] as Permission[]) {
        expect(hasPermission([first, second], permission)).toBe(hasPermission(first, permission) || hasPermission(second, permission));
      }
    });
  }
});

describe("sesión y navegación", () => {
  it("roles presentes prevalecen, incluido vacío; legacy solo sin roles", () => {
    expect(getRoles({ role: "ADMIN", roles: ["WAITER"] })).toEqual(["WAITER"]);
    expect(getRoles({ role: "ADMIN", roles: [] })).toEqual([]);
    expect(getRoles({ role: "KITCHEN" })).toEqual(["KITCHEN"]);
    expect(getRoles({ role: "WAITER", roles: null })).toEqual(["WAITER"]);
    expect(getRoles({ role: "OWNER", roles: [] })).toEqual(["OWNER"]);
    expect(getRoles(["OWNER", "SUPER_ADMIN", "fake"])).toEqual([]);
  });
  it.each([["WAITER", "/tables"], ["KITCHEN", "/kitchen"]])("%s entra en %s y cualquier otra ruta lo devuelve ahí", (role, route) => {
    expect(getRouteRedirect(role, route)).toBeNull();
    for (const path of PANEL.filter((p) => p !== route)) expect(getRouteRedirect(role, path)).toBe(route);
  });
  it("mesero y cocina a la vez: entra primero a mesas y puede ir a cocina", () => {
    const member = { role: "WAITER", roles: ["WAITER", "KITCHEN"] };
    expect(getLandingPath(member)).toBe("/tables");
    expect(getRouteRedirect(member, "/kitchen")).toBeNull();
    expect(getRouteRedirect(member, "/cash")).toBe("/tables");
  });
  it("al iniciar sesión el administrador entra a Caja si el cobro está activo", () => {
    expect(getEntryPath("ADMIN", true)).toBe("/cash");
    expect(getEntryPath("OWNER", true)).toBe("/cash");
    expect(getEntryPath("ADMIN", false)).toBe("/today");
    expect(getEntryPath("WAITER", true)).toBe("/tables");
    expect(getEntryPath("KITCHEN", true)).toBe("/kitchen");
  });
  it("sidebar usa matriz y límites de segmento", () => {
    const links = ["/today", "/orders", "/tables", "/menu", "/cash", "/settings"].map((href) => ({ href }));
    expect(filterAllowedLinks("WAITER", links).map((link) => link.href)).toEqual(["/tables"]);
    expect(filterAllowedLinks("ADMIN", links).map((link) => link.href)).toEqual(["/today", "/orders", "/tables", "/menu", "/cash", "/settings"]);
    expect(canAccessRoute("ADMIN", "/menux")).toBe(false);
    expect(canAccessRoute("ADMIN", "/settings/unknown")).toBe(true);
    expect(getLandingPath({ roles: [] })).toBe("/login");
    expect(getRouteRedirect(null, "/today")).toBe("/login");
    expect(getRouteRedirect({ roles: [] }, "/tables")).toBe("/login");
  });
});
