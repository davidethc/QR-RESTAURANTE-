import { describe, expect, it } from "vitest";
import { filterAllowedLinks } from "@/lib/permissions";
import { ALL_LINKS, NAV_GROUPS, currentNavLink, isNavLinkActive } from "./nav-links";

describe("menú del panel", () => {
  it("el administrador ve 11 opciones y Caja va primero", () => {
    expect(filterAllowedLinks("ADMIN", ALL_LINKS).map((l) => l.label)).toEqual([
      "Caja", "Mesas", "Cocina", "Pedidos", "Hoy", "Ventas", "Clientes", "Inventario", "Carta", "Personal", "Configuración",
    ]);
  });

  it("mesero y cocina ven solo su pantalla", () => {
    const links = NAV_GROUPS.flatMap((g) => g.links);
    expect(filterAllowedLinks("WAITER", links).map((l) => l.href)).toEqual(["/tables"]);
    expect(filterAllowedLinks("KITCHEN", links).map((l) => l.href)).toEqual(["/kitchen"]);
  });

  it("los agotados y las compras marcan Inventario", () => {
    expect(currentNavLink("/availability")?.label).toBe("Inventario");
    expect(currentNavLink("/inventory/compras")?.label).toBe("Inventario");
  });

  it("el reporte completo marca Ventas y el historial de seguridad marca Configuración", () => {
    expect(currentNavLink("/reports")?.label).toBe("Ventas");
    expect(currentNavLink("/sales")?.label).toBe("Ventas");
    expect(currentNavLink("/security")?.label).toBe("Configuración");
    expect(currentNavLink("/settings/printing")?.label).toBe("Configuración");
    expect(currentNavLink("/tables/abc/order")?.label).toBe("Mesas");
  });

  it("respeta los límites de la ruta", () => {
    const menu = ALL_LINKS.find((l) => l.href === "/menu")!;
    expect(isNavLinkActive(menu, "/menu/horarios")).toBe(true);
    expect(isNavLinkActive(menu, "/menux")).toBe(false);
  });
});
