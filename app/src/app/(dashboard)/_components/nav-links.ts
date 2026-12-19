import {
  Boxes,
  ChefHat,
  ClipboardList,
  Home,
  LayoutGrid,
  Contact,
  Settings,
  TrendingUp,
  Users,
  UtensilsCrossed,
  Wallet,
  type LucideIcon,
} from "lucide-react";

/**
 * `also`: pantallas que se abren desde esta y la dejan marcada en el menú
 * (el reporte completo sale de Ventas, los agotados de Inventario, el
 * historial de seguridad de Configuración). Así el menú tiene menos opciones y nadie se pierde.
 */
export type NavLink = { href: string; label: string; icon: LucideIcon; also?: readonly string[] };

export const NAV_GROUPS: readonly { label: string; links: readonly NavLink[] }[] = [
  {
    label: "Operación",
    links: [
      { href: "/cash", label: "Caja", icon: Wallet },
      { href: "/tables", label: "Mesas", icon: LayoutGrid },
      { href: "/kitchen", label: "Cocina", icon: ChefHat },
      { href: "/orders", label: "Pedidos", icon: ClipboardList },
    ],
  },
  {
    label: "Negocio",
    links: [
      { href: "/today", label: "Hoy", icon: Home },
      { href: "/sales", label: "Ventas", icon: TrendingUp, also: ["/reports"] },
      { href: "/customers", label: "Clientes", icon: Contact },
      { href: "/inventory", label: "Inventario", icon: Boxes, also: ["/availability"] },
      { href: "/menu", label: "Carta", icon: UtensilsCrossed },
    ],
  },
];

/** Lo que se toca de vez en cuando: va aparte, abajo del menú. */
export const SETTINGS_LINKS: readonly NavLink[] = [
  { href: "/staff", label: "Personal", icon: Users },
  { href: "/settings", label: "Configuración", icon: Settings, also: ["/security"] },
];

export const ALL_LINKS: readonly NavLink[] = [...NAV_GROUPS.flatMap((g) => g.links), ...SETTINGS_LINKS];

function under(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isNavLinkActive(link: NavLink, pathname: string): boolean {
  return [link.href, ...(link.also ?? [])].some((prefix) => under(pathname, prefix));
}

/** El enlace del menú que corresponde a la pantalla abierta (para la cabecera). */
export function currentNavLink(pathname: string): NavLink | undefined {
  return ALL_LINKS.find((link) => isNavLinkActive(link, pathname));
}
