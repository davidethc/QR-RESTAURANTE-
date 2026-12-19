import { expect, test } from "@playwright/test";
import { credentialsFor, login, missingCredentialsReason } from "./support/qa";

test.describe('Hoy: "Ventas del periodo" (M14)', () => {
  test("el dueño ve las tarjetas, los gráficos y cambia el periodo", async ({ page }) => {
    test.skip(!credentialsFor("owner"), missingCredentialsReason("owner"));
    await login(page, "owner");
    await page.goto("/today");
    for (const name of ["Ventas frente a compras", "Estadísticas rápidas de hoy", "Platos que más salen", "Últimas ventas"]) {
      await expect(page.getByRole("heading", { name })).toBeVisible();
    }
    await page.getByRole("combobox", { name: "Periodo" }).click();
    await page.getByRole("option", { name: "Últimos 7 días" }).click();
    await expect(page).toHaveURL(/range=7d/);
    await expect(page.getByText("los últimos 7 días")).toBeVisible();
  });

  test("en Ventas se abre el detalle de una venta", async ({ page }) => {
    test.skip(!credentialsFor("owner"), missingCredentialsReason("owner"));
    await login(page, "owner");
    await page.goto("/sales?range=30d");
    const open = page.getByRole("button", { name: /^Ver la venta #/ }).first();
    test.skip((await open.count()) === 0, "Sin ventas en los últimos 30 días");
    await open.click();
    const dialog = page.getByRole("dialog", { name: /^Venta #/ });
    await expect(dialog.getByRole("heading", { name: "Cómo pagó" })).toBeVisible();
    await expect(dialog.getByRole("link", { name: "Imprimir" })).toBeVisible();
  });

  test("«Ver más cifras» abre las ventas del periodo y su filtro cambia la URL", async ({ page }) => {
    test.skip(!credentialsFor("owner"), missingCredentialsReason("owner"));
    await login(page, "owner");
    await page.goto("/today?mas=1");
    await expect(page.getByRole("heading", { name: "Ventas del periodo" })).toBeVisible();

    const range = page.getByRole("radiogroup", { name: "Rango de fechas" }).or(page.getByRole("group", { name: "Rango de fechas" }));
    await expect(range).toBeVisible();
    await range.getByText("7 días", { exact: true }).click();
    await expect(page).toHaveURL(/preset=last7/);
    await expect(page.getByRole("heading", { name: "Ventas del periodo" })).toBeVisible();
  });

  test("el mesero no ve el panel de ventas", async ({ page }) => {
    test.skip(!credentialsFor("waiter"), missingCredentialsReason("waiter"));
    await login(page, "waiter");
    await page.goto("/today");
    // /today puede redirigir al mesero a su pantalla; en ningún caso aparece el panel.
    await page.waitForLoadState("domcontentloaded");
    await expect(page.getByRole("heading", { name: "Ventas del periodo" })).toHaveCount(0);
  });
});
