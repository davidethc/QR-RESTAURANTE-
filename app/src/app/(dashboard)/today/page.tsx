import { requireRouteAccess } from "@/lib/auth/require-route-access";
import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Armchair,
  Boxes,
  BookOpen,
  ChartColumn,
  ChefHat,
  CircleSlash,
  Flame,
  HandCoins,
  Info,
  Lock,
  LockOpen,
  PackageCheck,
  PiggyBank,
  Receipt,
  ReceiptText,
  ShoppingBasket,
  ShoppingCart,
  TrendingUp,
  Truck,
  Users,
  WalletCards,
  type LucideIcon,
  BellRing,
  Inbox,
} from "lucide-react";
import { DonutChart } from "@/components/charts/donut-chart";
import { LineChart } from "@/components/charts/line-chart";
import { posPressable } from "@/components/shared/pos-tone";
import { getPrintingSettings } from "@/lib/actions/printing";
import { getSalesByCategory, getSalesByProduct } from "@/lib/actions/reports";
import { parseDashboardRange } from "@/lib/home-dashboard";
import { dayRows, parsePanelRange, plural, purchaseTotals, type PanelRange } from "@/lib/panel";
import { getEntryPath } from "@/lib/permissions";
import { getAvailabilityItems, type AvailabilityItem } from "@/lib/queries/availability";
import { getOpenCashSessionId } from "@/lib/queries/cash";
import { listCustomers, listSalesNotes } from "@/lib/queries/customers";
import { getHomeDashboard } from "@/lib/queries/home-dashboard";
import { getInventoryAlerts, getProfitReport, listPurchases } from "@/lib/queries/inventory";
import { getReportsTimezoneSettings } from "@/lib/queries/reports";
import { getDashboardSummary, getMyRestaurant, getRestaurantSettings, getSalesReport } from "@/lib/queries/staff";
import { addDays, businessToday, type RangePresetKey } from "@/lib/reports-dates";
import { cn, formatPrice } from "@/lib/utils";
import { HomeDashboardCards } from "./_components/home-dashboard";
import { LatestSales } from "./_components/latest-sales";
import { CardLink, FactGrid, KpiCard, MiniCard, PanelCard } from "./_components/panel-cards";
import { RangeSelect, RefreshButton } from "./_components/panel-controls";
import { TodayNewOrder } from "./_components/today-new-order";
import { TodayRangeFilter } from "./_components/today-range-filter";

// Ver la nota en (dashboard)/layout.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Hoy" };

const QUARTER_DAYS = 90;
/** Con menos clientes que estos la dona no dice nada: se muestran las categorías. */
const MIN_DONUT_CUSTOMERS = 3;

/** "Ver más cifras" se abre en el mismo periodo que se estaba viendo. */
const DETAIL_PRESET: Record<PanelRange, RangePresetKey> = { hoy: "today", "7d": "last7", "30d": "last30" };

const LONG_DATE = new Intl.DateTimeFormat("es-EC", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/**
 * Panel del negocio (solo dueño y administrador): lo que se vendió, lo que se
 * gastó y lo que falta por resolver, con gráficos y las últimas ventas. Cada
 * bloque lleva a la pantalla donde se hace algo con ese dato.
 */
export default async function TodayPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; preset?: string; from?: string; to?: string; mas?: string; entrada?: string }>;
}) {
  await connection();
  const session = await getMyRestaurant();
  requireRouteAccess(session, "/today");

  const restaurantId = session.restaurant.id;
  const [params, settings, tz] = await Promise.all([
    searchParams,
    getRestaurantSettings(restaurantId),
    getReportsTimezoneSettings(restaurantId),
  ]);
  // Recién iniciada la sesión (login o PIN): cada quien a la pantalla donde trabaja.
  if (params.entrada !== undefined) {
    const entry = getEntryPath(session, settings.billing_enabled);
    if (entry !== "/today") redirect(entry);
  }

  const range = parsePanelRange(params.range);
  const timezone = tz.timezone;
  const cutoff = tz.business_day_cutoff;
  const today = businessToday(timezone, cutoff);
  const from = addDays(today, 1 - range.days);
  const quarter = { restaurantId, from: addDays(today, 1 - QUARTER_DAYS), to: today };
  const showMore = params.mas !== undefined || params.preset !== undefined;
  const detailRange = showMore ? parseDashboardRange({ ...params, preset: params.preset ?? DETAIL_PRESET[range.value] }, timezone, cutoff) : null;

  // El día y la semana siempre hacen falta (cifras de hoy y gráfico); el mes solo si se pide.
  const dayReport = getSalesReport(restaurantId, 1);
  const weekReport = getSalesReport(restaurantId, 7);
  const [salesToday, salesWeek, sales, profit, purchases, stock, summary, availability, cashId, weekNotes, dishes, categories, customers, printing, detail] =
    await Promise.all([
      dayReport,
      weekReport,
      range.days === 1 ? dayReport : range.days === 7 ? weekReport : getSalesReport(restaurantId, range.days),
      getProfitReport(restaurantId, range.days).catch(() => null),
      listPurchases(restaurantId, 300).catch(() => []),
      getInventoryAlerts(restaurantId).catch(() => null),
      getDashboardSummary(restaurantId),
      getAvailabilityItems(restaurantId).catch((): AvailabilityItem[] => []),
      getOpenCashSessionId(restaurantId).catch(() => null),
      listSalesNotes(restaurantId, 7).catch(() => []),
      getSalesByProduct(quarter),
      getSalesByCategory(quarter),
      listCustomers(restaurantId).catch(() => []),
      getPrintingSettings(restaurantId),
      detailRange
        ? getHomeDashboard(restaurantId, detailRange.range.from, detailRange.range.to).catch(() => "error" as const)
        : Promise.resolve(null),
    ]);

  const bought = purchaseTotals(purchases, from, today);
  const open = salesToday.open_bills ?? { count: 0, total: 0 };
  const stockOut = stock?.items.filter((i) => i.stock_qty <= 0).length ?? 0;
  const stockLow = (stock?.items.length ?? 0) - stockOut;
  const variants = availability.filter((i) => i.itemType === "variant");
  const soldOut = variants.filter((i) => !i.available);
  const week = dayRows({
    from: salesWeek.from,
    to: salesWeek.to,
    sales: salesWeek.by_day,
    purchases,
    notes: weekNotes,
    timezone,
    cutoff,
  });
  const weekIsEmpty = week.every((d) => d.sales === 0 && d.purchases === 0);
  const topDishes = dishes.ok ? [...dishes.data].sort((a, b) => Number(b.quantity) - Number(a.quantity)).slice(0, 5) : [];
  const spenders = customers.filter((c) => Number(c.total_spent) > 0).sort((a, b) => Number(b.total_spent) - Number(a.total_spent)).slice(0, 5);
  const byCustomer = spenders.length >= MIN_DONUT_CUSTOMERS;
  const donut = byCustomer
    ? spenders.map((c) => ({ label: c.name, value: Number(c.total_spent) }))
    : categories.ok
      ? categories.data.map((c) => ({ label: c.category_name, value: Number(c.gross_sales) }))
      : [];

  const query = range.value === "hoy" ? "" : `&range=${range.value}`;
  const salesHref = range.value === "hoy" ? "/sales" : `/sales?range=${range.value}`;
  const pending = [
    { href: "/orders", icon: Inbox, count: summary.pending_orders, one: "pedido por aprobar", many: "pedidos por aprobar" },
    { href: "/orders?view=calls", icon: BellRing, count: summary.pending_calls, one: "mesa llamando", many: "mesas llamando" },
    {
      href: settings.kitchen_ready_step ? "/orders?view=ready" : "/orders?view=progress",
      icon: PackageCheck,
      count: summary.ready_orders,
      one: "pedido listo para entregar",
      many: "pedidos listos para entregar",
    },
  ].filter((p) => p.count > 0);

  return (
    <main data-caja className="min-h-full bg-background">
      <div className="mx-auto flex w-full max-w-[90rem] flex-col gap-5 px-4 pt-5 pb-12 md:px-6">
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div className="min-w-0">
            <h1 className="text-display leading-tight font-bold text-balance text-foreground">{session.restaurant.name}</h1>
            <p className="text-body text-muted-foreground">
              Resumen de <strong className="font-semibold text-foreground">{range.sentence}</strong>
              <span aria-hidden className="mx-2 text-border-strong">|</span>
              {LONG_DATE.format(new Date(`${today}T00:00:00Z`))}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <RangeSelect value={range.value} />
            <RefreshButton />
            <TodayNewOrder canCharge billingEnabled={settings.billing_enabled} />
          </div>
        </header>

        {pending.length > 0 && (
          <ul aria-label="Necesita atención ahora" className="flex flex-wrap gap-2">
            {pending.map(({ icon: Icon, ...p }) => (
              <li key={p.href}>
                <Link
                  href={p.href}
                  className={cn(
                    posPressable,
                    "flex min-h-11 items-center gap-2 rounded-full border border-attention-border bg-attention-soft px-4 text-body-sm font-semibold text-attention-soft-foreground hover:border-attention"
                  )}
                >
                  <Icon className="size-4" aria-hidden />
                  {plural(p.count, p.one, p.many)}
                </Link>
              </li>
            ))}
          </ul>
        )}

        <section aria-label="Dinero del periodo" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            color="violet"
            icon={ReceiptText}
            period={range.label}
            label="Ventas totales"
            count={plural(sales.summary.tickets, "venta", "ventas")}
            value={formatPrice(Number(sales.summary.total_sold))}
            href={salesHref}
          />
          <KpiCard
            color="amber"
            icon={HandCoins}
            period="Ahora"
            label="Por cobrar"
            count={plural(open.count, "cuenta", "cuentas")}
            value={formatPrice(Number(open.total))}
            href="/cash"
          />
          <KpiCard
            color="green"
            icon={ShoppingBasket}
            period={range.label}
            label="Compras"
            count={plural(bought.count, "compra", "compras")}
            value={formatPrice(bought.total)}
            href="/inventory/compras"
          />
          <KpiCard
            color="red"
            icon={WalletCards}
            period={range.label}
            label="Gastos"
            count={plural(profit?.expenses.length ?? 0, "gasto", "gastos")}
            value={formatPrice(profit?.expenses_total ?? 0)}
            href={`/sales?vista=ganancias${query}`}
          />
        </section>

        <section aria-label="Para revisar" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MiniCard
            figures={[
              { value: stock?.enabled ? String(stockLow) : "—", label: "Queda poco", tone: stockLow > 0 ? "warn" : undefined },
              { value: stock?.enabled ? String(stockOut) : "—", label: "Se acabó", tone: stockOut > 0 ? "danger" : undefined },
            ]}
            icon={Boxes}
            color="violet"
            note={stock?.enabled ? "Insumos" : "Sin activar"}
            href="/inventory"
            cta={stock?.enabled ? "Ver inventario" : "Empezar"}
          />
          <MiniCard
            figures={[{ value: String(soldOut.length), label: soldOut.length === 1 ? "Plato agotado" : "Platos agotados", tone: soldOut.length > 0 ? "danger" : undefined }]}
            icon={CircleSlash}
            color="red"
            note={soldOut.length > 0 ? `De ${variants.length} en la carta` : "Todo disponible"}
            href="/availability"
            cta="Ver platos"
          />
          <MiniCard
            figures={[{ value: formatPrice(bought.owedTotal), label: "Por pagar a proveedores" }]}
            icon={Truck}
            color="orange"
            note={plural(bought.owedCount, "compra", "compras")}
            href="/inventory/proveedores"
            cta="Ver a quién"
          />
          <MiniCard
            figures={[
              {
                value: profit ? formatPrice(profit.profit) : "—",
                label: profit && profit.profit < 0 ? "Pérdida" : "Te queda",
                tone: profit && profit.profit < 0 ? "danger" : undefined,
              },
            ]}
            icon={PiggyBank}
            color="teal"
            note={profit && profit.sold > 0 && profit.cost === 0 ? "Sin la comida" : range.label}
            href={`/sales?vista=ganancias${query}`}
            cta="Ver ganancias"
          />
        </section>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <PanelCard title="Ventas frente a compras" detail="Últimos 7 días" icon={TrendingUp} color="amber">
            {weekIsEmpty ? (
              <EmptyNote icon={TrendingUp}>Cuando cobres la primera cuenta de la semana, la curva aparece aquí.</EmptyNote>
            ) : (
              <LineChart
                title="Ventas frente a compras de los últimos 7 días"
                label="Ventas"
                secondLabel="Compras"
                extraLabel="Cuentas cobradas"
                points={week.map((d) => ({ date: d.date, value: d.sales, second: d.purchases, extra: d.count }))}
                smooth
                labels
              />
            )}
          </PanelCard>
          <PanelCard title="Estadísticas rápidas de hoy" icon={Info} color="green">
            <FactGrid
              facts={[
                { label: "Ventas de hoy", value: String(salesToday.summary.tickets), icon: ShoppingCart, color: "neutral" },
                { label: "Cuenta promedio", value: formatPrice(Number(salesToday.summary.avg_ticket)), icon: Receipt, color: "violet" },
                { label: "Mesas ocupadas", value: `${summary.occupied_tables} de ${summary.total_tables}`, icon: Armchair, color: "blue" },
                { label: "Pedidos en cocina", value: String(summary.accepted_orders + summary.preparing_orders), icon: ChefHat, color: "orange" },
                { label: "Caja", value: cashId ? "Abierta" : "Cerrada", icon: cashId ? LockOpen : Lock, color: cashId ? "green" : "red" },
                { label: "Platos en la carta", value: String(variants.length), icon: BookOpen, color: "green" },
              ]}
            />
          </PanelCard>
        </div>

        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          <PanelCard
            title={byCustomer ? "Mejores clientes" : "Lo que más se vende"}
            detail={byCustomer ? "Los 5 que más consumen" : "Por categoría, últimos 3 meses"}
            icon={byCustomer ? Users : ChartColumn}
            link={byCustomer ? { href: "/customers", label: "Ver clientes" } : { href: `/sales?vista=platos${query}`, label: "Ver platos" }}
          >
            {donut.length === 0 ? (
              <EmptyNote icon={ChartColumn}>Todavía no hay ventas cobradas para comparar.</EmptyNote>
            ) : (
              <DonutChart
                title={byCustomer ? "Consumo de los 5 mejores clientes" : "Ventas por categoría"}
                center={byCustomer ? "Consumo total" : "Vendido"}
                items={donut}
                className="my-auto"
              />
            )}
          </PanelCard>
          <PanelCard title="Platos que más salen" detail="Últimos 3 meses" icon={Flame} color="amber" link={{ href: `/sales?vista=platos${query}`, label: "Ver todos" }}>
            {topDishes.length === 0 ? (
              <EmptyNote icon={Flame}>Aquí sale el orden de los platos más pedidos.</EmptyNote>
            ) : (
              <ol className="flex flex-col divide-y divide-border">
                {topDishes.map((p) => (
                  <li key={p.product_id ?? p.product_name} className="flex items-center gap-3 py-3">
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-body text-foreground">{p.product_name}</span>
                      <span className="truncate text-body-sm text-muted-foreground">{p.category_name ?? "Sin categoría"}</span>
                    </span>
                    <span className="shrink-0 rounded-full bg-[#E3E1F1] px-3 py-1 text-body-sm font-semibold tabular-nums text-[#322E6B]">
                      {plural(Number(p.quantity), "vendido", "vendidos")}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </PanelCard>
          <PanelCard title="Últimas ventas" detail="Toca una para ver su detalle" icon={Receipt} color="green" link={{ href: "/sales?range=7d", label: "Ver todas" }} className="lg:col-span-2 xl:col-span-1">
            {weekNotes.length === 0 ? (
              <EmptyNote icon={Receipt}>Las cuentas que cobres en Caja aparecen aquí.</EmptyNote>
            ) : (
              <LatestSales notes={weekNotes.slice(0, 5)} timeZone={timezone} settings={printing} canSetCustomer />
            )}
          </PanelCard>
        </div>

        {detail && detailRange ? (
          <section aria-labelledby="today-dashboard" className="flex flex-col gap-3">
            <header className="flex flex-col gap-2 border-t border-border pt-5 lg:flex-row lg:items-center lg:justify-between">
              <h2 id="today-dashboard" className="text-title-sm font-bold text-foreground">
                Ventas del periodo
              </h2>
              <TodayRangeFilter timezone={timezone} businessDayCutoff={cutoff} range={detailRange.range} preset={detailRange.preset} />
            </header>
            {detail === "error" ? (
              <p role="alert" className="rounded-card border border-border bg-card p-4 text-meta text-muted-foreground">
                No pudimos cargar las ventas del periodo. Recarga la página para intentar de nuevo.
              </p>
            ) : (
              <HomeDashboardCards data={detail} topCustomers={byCustomer ? undefined : spenders} />
            )}
          </section>
        ) : (
          <div className="flex justify-center text-body-sm">
            <CardLink href={`/today?mas=1${query}`}>Ver más cifras: propinas, canales y días de la semana</CardLink>
          </div>
        )}
      </div>
    </main>
  );
}

function EmptyNote({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return (
    <div className="flex min-h-48 flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border px-6 text-center">
      <Icon className="size-6 text-muted-foreground" aria-hidden />
      <p className="max-w-xs text-body-sm text-balance text-muted-foreground">{children}</p>
    </div>
  );
}
