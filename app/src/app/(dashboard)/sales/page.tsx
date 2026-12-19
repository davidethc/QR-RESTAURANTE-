import { requireRouteAccess } from "@/lib/auth/require-route-access";
import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import { BarChart3, CircleAlert, CircleDollarSign, Info, ShoppingCart, TrendingUp, Wallet } from "lucide-react";
import { LineChart } from "@/components/charts/line-chart";
import { posPressable } from "@/components/shared/pos-tone";
import { getPrintingSettings } from "@/lib/actions/printing";
import { dayRows, parsePanelRange } from "@/lib/panel";
import { canAccessRoute } from "@/lib/permissions";
import { listSalesNotes } from "@/lib/queries/customers";
import { getProfitReport } from "@/lib/queries/inventory";
import { getReportsTimezoneSettings } from "@/lib/queries/reports";
import { getMyRestaurant, getSalesReport } from "@/lib/queries/staff";
import { businessDate } from "@/lib/reports-dates";
import { cn, formatPrice } from "@/lib/utils";
import { RangeSelect, RefreshButton } from "../today/_components/panel-controls";
import { DishesAndPayments } from "./_components/dishes-and-payments";
import { ProfitSummary } from "./_components/profit-summary";
import { SalesViewTabs, type SalesView } from "./_components/range-tabs";
import { SalesKpis, type SalesKpi } from "./_components/sales-kpis";
import { SalesTable } from "./_components/sales-table";

// Ver la nota en (dashboard)/layout.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Ventas" };

/**
 * Ventas: las cuatro cifras del periodo, la curva por día y debajo cada venta,
 * que se abre para ver qué pidió, cómo pagó e imprimirla. Los platos y las
 * ganancias tienen su propia pestaña.
 */
export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; vista?: string }>;
}) {
  await connection();
  const session = await getMyRestaurant();
  requireRouteAccess(session, "/sales");

  const params = await searchParams;
  const restaurantId = session.restaurant.id;
  const range = parsePanelRange(params.range);
  // Las ganancias muestran costos y sueldos: las ve quien maneja el inventario.
  const canProfit = canAccessRoute(session, "/inventory");
  const view: SalesView = params.vista === "platos" ? "platos" : params.vista === "ganancias" && canProfit ? "ganancias" : "ventas";

  // Un solo día no hace una curva: con "Hoy" el gráfico muestra la semana.
  const chartDays = range.days === 1 ? 7 : range.days;
  const periodReport = getSalesReport(restaurantId, range.days);
  const listing = view === "ventas";
  const [report, chartReport, notes, printing, profit, tz] = await Promise.all([
    periodReport,
    chartDays === range.days ? periodReport : getSalesReport(restaurantId, chartDays),
    listing ? listSalesNotes(restaurantId, chartDays) : Promise.resolve([]),
    listing ? getPrintingSettings(restaurantId) : Promise.resolve(null),
    canProfit && view !== "platos"
      ? getProfitReport(restaurantId, range.days).catch((error) => {
          if (view === "ganancias") throw error;
          return null;
        })
      : Promise.resolve(null),
    getReportsTimezoneSettings(restaurantId),
  ]);

  const { summary } = report;
  const byOrders = report.source === "orders";
  const open = report.open_bills;
  const timezone = tz.timezone;
  const cutoff = tz.business_day_cutoff;
  const days = dayRows({ from: chartReport.from, to: chartReport.to, sales: chartReport.by_day, notes, timezone, cutoff });
  const periodNotes =
    range.days === chartDays ? notes : notes.filter((n) => businessDate(new Date(n.at), timezone, cutoff) >= report.from);

  const foot = `Resumen de ${range.sentence}`;
  const kpis: SalesKpi[] = [
    { label: byOrders ? "Pedidos entregados" : "Ventas", value: String(summary.tickets), icon: ShoppingCart, color: "violet", foot },
    { label: "Vendido", value: formatPrice(Number(summary.total_sold)), icon: CircleDollarSign, color: "blue", foot },
  ];
  if (profit) {
    kpis.push({
      label: profit.profit < 0 ? "Pérdida" : "Ganancia",
      value: formatPrice(Math.abs(profit.profit)),
      icon: Wallet,
      color: profit.profit < 0 ? "red" : "green",
      foot: profit.sold > 0 && profit.cost === 0 ? "Sin restar la comida todavía" : foot,
      href: `/sales?vista=ganancias${range.value === "hoy" ? "" : `&range=${range.value}`}`,
    });
  }
  if (open) {
    kpis.push({
      label: "Por cobrar",
      value: formatPrice(Number(open.total)),
      icon: CircleAlert,
      color: "red",
      foot: open.count === 0 ? "Ninguna cuenta abierta" : open.count === 1 ? "1 cuenta abierta ahora" : `${open.count} cuentas abiertas ahora`,
      href: canAccessRoute(session, "/cash") ? "/cash" : undefined,
    });
  }

  return (
    <main data-caja className="min-h-full bg-background">
      <div className="mx-auto flex w-full max-w-[90rem] flex-col gap-5 px-4 pt-5 pb-12 md:px-6">
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div className="min-w-0">
            <h1 className="text-display leading-tight font-bold text-foreground">Ventas</h1>
            <p className="text-body text-muted-foreground">Toca una venta para ver qué pidió, cómo pagó e imprimirla.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <RangeSelect value={range.value} />
            <RefreshButton label={false} />
            <Link
              href="/reports"
              className={cn(
                posPressable,
                "inline-flex h-11 items-center gap-2 rounded-button border border-border bg-card px-4 text-body-sm font-semibold text-foreground hover:border-border-strong"
              )}
            >
              <BarChart3 className="size-4" aria-hidden />
              Reporte completo
            </Link>
          </div>
        </header>

        <SalesViewTabs range={range.value} view={view} canProfit={canProfit} />

        {byOrders && (
          <p className="flex items-center gap-3 rounded-card border border-info-border bg-info-soft px-4 py-3 text-body-sm text-info-soft-foreground">
            <Info className="size-5 shrink-0" aria-hidden />
            Sin cobro activo, esto suma los pedidos entregados. Para ver cada venta con su pago, activa el cobro en Configuración.
          </p>
        )}

        {view === "ganancias" && profit ? (
          <ProfitSummary restaurantId={restaurantId} report={profit} />
        ) : view === "platos" ? (
          <DishesAndPayments report={report} />
        ) : (
          <>
            <SalesKpis kpis={kpis} />

            <section aria-labelledby="sales-trend" className="flex flex-col gap-4 rounded-[1.25rem] border border-border bg-card p-4 sm:p-6">
              <header className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 id="sales-trend" className="text-title-sm leading-snug font-bold text-foreground">
                    Tendencia de ventas
                  </h2>
                  <p className="text-body-sm text-muted-foreground">Pasa el puntero o toca un punto para ver cuánto se vendió ese día.</p>
                </div>
                <span className="rounded-full border border-border px-3 py-1 text-caption font-semibold text-muted-foreground">
                  Últimos {chartDays} días
                </span>
              </header>
              {days.every((d) => d.sales === 0) ? (
                <div className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border px-6 text-center">
                  <TrendingUp className="size-6 text-muted-foreground" aria-hidden />
                  <p className="max-w-xs text-body-sm text-balance text-muted-foreground">Cuando cobres la primera cuenta, la curva aparece aquí.</p>
                </div>
              ) : (
                <LineChart
                  title="Ventas por día"
                  label="Vendido"
                  extraLabel={byOrders ? undefined : "Ventas"}
                  points={days.map((d) => ({ date: d.date, value: d.sales, extra: d.count }))}
                  color="var(--chart-trend)"
                />
              )}
            </section>

            {printing && !byOrders && (
              <SalesTable
                key={range.value}
                notes={periodNotes}
                timeZone={timezone}
                settings={printing}
                canSetCustomer={canAccessRoute(session, "/customers")}
              />
            )}
          </>
        )}
      </div>
    </main>
  );
}
