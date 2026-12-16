import { expect, test } from "@playwright/test";
import { credentialsFor, missingCredentialsReason, newSession, type QaRole } from "../support/qa";

// Sidebar links per role, derived from lib/permissions.ts and _components/nav-links.ts
// (read-only checks, no data is touched). "Reportes" opens from Ventas and
// "Historial de seguridad" from Configuración, so neither is in the menu.
const ALL_LINKS = [
  "Caja", "Mesas", "Cocina", "Pedidos", "Disponibilidad",
  "Hoy", "Ventas", "Carta", "Personal", "Configuración",
];
const NOT_IN_MENU = ["Reportes", "Historial de seguridad"];

const visibleLinks: Record<QaRole, string[]> = {
  owner: ALL_LINKS,
  waiter: ["Mesas"],
  kitchen: ["Cocina"],
};

const landing: Record<QaRole, RegExp> = {
  // Caja when the restaurant uses billing; Hoy otherwise.
  owner: /\/(cash|today)/,
  waiter: /\/tables/,
  kitchen: /\/kitchen/,
};

test.describe.configure({ timeout: 240_000 });
const SLOW = { timeout: 90_000 };

test.describe("Roles: landing, guards and navigation (monky-qa)", () => {
  for (const role of ["owner", "waiter", "kitchen"] as const) {
    test(`${role} lands on their page and the nav hides what the role cannot use (case 19)`, async ({ browser }) => {
      test.skip(!credentialsFor(role), missingCredentialsReason(role));
      const { context, page } = await newSession(browser, role);
      try {
        await expect(page).toHaveURL(landing[role], SLOW);
        // The client-side redirect after login can leave the dev server rendering for a long time
        // (see RESULTS.md, finding F1); reload the landing page so the nav assertions start from a settled page.
        await page.goto(page.url());
        const nav = page.getByRole("navigation");
        for (const label of [...ALL_LINKS, ...NOT_IN_MENU]) {
          const link = nav.getByRole("link", { name: new RegExp(`^${label}( \\d+.*)?$`) });
          if (visibleLinks[role].includes(label)) {
            await expect(link, `${role} should see "${label}"`).toBeVisible(SLOW);
          } else {
            await expect(link, `${role} should not see "${label}"`).toHaveCount(0, SLOW);
          }
        }
      } finally {
        await context.close();
      }
    });
  }

  test("waiter is sent away from /reports and /security", async ({ browser }) => {
    test.skip(!credentialsFor("waiter"), missingCredentialsReason("waiter"));
    const { context, page } = await newSession(browser, "waiter");
    try {
      for (const path of ["/reports", "/security"]) {
        await page.goto(path);
        await expect(page).not.toHaveURL(new RegExp(path), SLOW);
        await expect(page).toHaveURL(/\/tables/, SLOW);
      }
    } finally {
      await context.close();
    }
  });

  test("kitchen is bounced from /orders, /reports and /security to /kitchen", async ({ browser }) => {
    test.skip(!credentialsFor("kitchen"), missingCredentialsReason("kitchen"));
    const { context, page } = await newSession(browser, "kitchen");
    try {
      await page.goto("/orders");
      await expect(page).toHaveURL(/\/kitchen/, SLOW);
      for (const path of ["/reports", "/security"]) {
        await page.goto(path);
        await expect(page).toHaveURL(/\/kitchen/, SLOW);
        await expect(page).not.toHaveURL(new RegExp(path), SLOW);
      }
    } finally {
      await context.close();
    }
  });
});
