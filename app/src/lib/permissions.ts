/**
 * Permisos de navegación. La base conserva su propia autorización.
 * Tres roles: el administrador lo hace todo (también la caja), el mesero solo
 * toma pedidos en las mesas y cocina solo mira las comandas.
 */
export type Permission =
  | "home" | "pos" | "tables" | "kitchen" | "orders.attend" | "cash.manage" | "sales.summary"
  | "availability.edit" | "digitalMenu.view" | "printing.manage"
  | "menu.manage" | "members.manage" | "branch.edit"
  | "sales.view" | "customers.manage" | "reports.view" | "inventory.manage" | "members.manageAdmins" | "branch.create" | "branch.delete";

export const ROLE_PERMISSIONS: Readonly<Record<"OWNER" | "ADMIN" | "WAITER" | "KITCHEN", readonly (Permission | "*")[]>> = {
  OWNER: ["*"],
  ADMIN: ["*"],
  WAITER: ["tables"],
  KITCHEN: ["kitchen"],
};

export type PermissionRole = keyof typeof ROLE_PERMISSIONS;
export type PermissionSource = string | readonly string[] | {
  role?: string | null;
  roles?: readonly string[] | null;
} | null | undefined;

export function getRoles(source: PermissionSource): PermissionRole[] {
  if (!source) return [];
  const member = typeof source === "object" && !Array.isArray(source)
    ? source as { role?: string | null; roles?: readonly string[] | null }
    : null;
  // OWNER no es asignable en roles[]: lo identifica exclusivamente el campo legacy.
  if (source === "OWNER" || member?.role === "OWNER") return ["OWNER"];
  const values = typeof source === "string" ? [source]
    : member ? member.roles ?? (member.role ? [member.role] : [])
    : source as readonly string[];
  return [...new Set(values)].filter((role): role is PermissionRole =>
    role !== "OWNER" && Object.hasOwn(ROLE_PERMISSIONS, role));
}

export function hasPermission(source: PermissionSource, permission: Permission): boolean {
  return getRoles(source).some((role) => {
    const permissions: readonly string[] = ROLE_PERMISSIONS[role];
    return permissions.includes("*") || permissions.includes(permission);
  });
}

export function canHandleMoney(source: PermissionSource): boolean {
  return hasPermission(source, "cash.manage");
}

/** Compatibilidad con los consumidores legacy; no convierte gestores parciales en ADMIN. */
export function isManager(source: PermissionSource): boolean {
  return getRoles(source).some((role) => role === "OWNER" || role === "ADMIN");
}

export const ROUTE_PERMISSIONS: Readonly<Record<string, Permission>> = {
  "/today": "home",
  // Desviación temporal de la spec §6 hasta que /tables cubra aceptar pedidos QR y atender llamadas.
  "/orders": "orders.attend",
  "/tables": "tables",
  "/kitchen": "kitchen",
  "/menu": "menu.manage",
  "/cash": "cash.manage",
  "/staff": "members.manage",
  "/sales": "sales.view",
  "/customers": "customers.manage",
  "/reports": "reports.view",
  "/inventory": "inventory.manage",
  "/settings": "branch.edit",
  // M12: same roles as can_manage_digital_menu (OWNER, ADMIN).
  "/settings/menu-digital": "branch.edit",
  // M16: every role prints (spec §6); more specific than /settings.
  "/settings/printing": "printing.manage",
  "/security": "members.manageAdmins",
  // Rutas especificadas en M02/M16, todavía sin páginas en esta rama.
  "/disponibilidad": "availability.edit",
  "/availability": "availability.edit",
  "/ajustes/impresion": "printing.manage",
};

function routePermission(path: string): Permission | undefined {
  const pathname = path.split(/[?#]/, 1)[0];
  // Longest matching prefix wins, so /settings/printing beats /settings.
  const route = Object.keys(ROUTE_PERMISSIONS)
    .filter((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
    .sort((a, b) => b.length - a.length)[0];
  return route ? ROUTE_PERMISSIONS[route] : undefined;
}

export function canAccessRoute(source: PermissionSource, path: string): boolean {
  const permission = routePermission(path);
  return permission !== undefined && hasPermission(source, permission);
}

export function getLandingPath(source: PermissionSource): string {
  const roles = getRoles(source);
  if (isManager(source)) return "/today";
  for (const role of roles) {
    if (role === "WAITER") return "/tables";
    if (role === "KITCHEN") return "/kitchen";
  }
  return hasPermission(source, "home") ? "/today" : "/login";
}

/**
 * Primera pantalla al iniciar sesión. Quien cobra empieza en Caja, que es
 * donde trabaja (si el restaurante no usa el cobro, en Hoy); el mesero y
 * cocina, en la suya.
 */
export function getEntryPath(source: PermissionSource, billingEnabled: boolean): string {
  return billingEnabled && canHandleMoney(source) ? "/cash" : getLandingPath(source);
}

export function getRouteRedirect(source: PermissionSource, path: string): string | null {
  if (canAccessRoute(source, path)) return null;
  const landing = getLandingPath(source);
  return canAccessRoute(source, landing) ? landing : "/login";
}

export function filterAllowedLinks<T extends { href: string }>(source: PermissionSource, links: readonly T[]): T[] {
  return links.filter((link) => canAccessRoute(source, link.href));
}
