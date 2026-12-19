import { CreditCard, HandCoins, Percent, Receipt, Trophy } from "lucide-react";
import { DonutChart } from "@/components/charts/donut-chart";
import { EmptyState } from "@/components/shared/empty-state";
import { PAYMENT_METHOD_LABEL } from "@/lib/payment-method-labels";
import { formatPrice } from "@/lib/utils";
import type { SalesReport } from "@/types/staff";
import { FactGrid, PanelCard } from "../../today/_components/panel-cards";

/** Qué platos se vendieron en el periodo y con qué pagaron. */
export function DishesAndPayments({ report }: { report: SalesReport }) {
  const { summary } = report;
  const byBills = report.source === "bills";
  const top = Math.max(0, ...report.top_products.map((p) => p.quantity));

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      {byBills && (
        <PanelCard title="Cómo te pagaron" icon={CreditCard} color="violet">
          {report.by_method.length === 0 ? (
            <EmptyState icon={CreditCard} title="Sin pagos en este periodo" description="Los cobros de Caja aparecen aquí por forma de pago." />
          ) : (
            <DonutChart
              title="Formas de pago"
              center="Cobrado"
              items={report.by_method.map((m) => ({ label: PAYMENT_METHOD_LABEL[m.method], value: Number(m.total) }))}
            />
          )}
          <FactGrid
            facts={[
              { label: "Cuenta promedio", value: formatPrice(Number(summary.avg_ticket)), icon: Receipt, color: "violet" },
              { label: "Propinas", value: formatPrice(Number(summary.tips)), icon: HandCoins, color: "green" },
              { label: "Descuentos", value: formatPrice(Number(summary.discounts)), icon: Percent, color: "red" },
            ]}
          />
        </PanelCard>
      )}

      <PanelCard title="Lo más pedido" icon={Trophy} color="amber" className={byBills ? undefined : "lg:col-span-2"}>
        {report.top_products.length === 0 ? (
          <EmptyState icon={Trophy} title="Sin ventas en este periodo" description="Elige un periodo más largo o cobra la primera cuenta." />
        ) : (
          <ol className="flex flex-col">
            {report.top_products.map((p, i) => (
              <li key={p.name} className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 border-b border-border py-3 last:border-b-0">
                <span className="text-body-sm font-bold tabular-nums text-muted-foreground">{i + 1}</span>
                <span className="truncate text-body text-foreground">{p.name}</span>
                <span className="text-right text-body-sm tabular-nums text-muted-foreground">
                  ×{p.quantity} <strong className="ml-2 inline-block min-w-18 text-body font-bold text-foreground">{formatPrice(Number(p.total))}</strong>
                </span>
                <span aria-hidden className="col-span-2 col-start-2 h-1.5 overflow-hidden rounded-full bg-secondary">
                  <span className="block h-full rounded-full bg-[#4B4596]" style={{ width: `${top > 0 ? (p.quantity / top) * 100 : 0}%` }} />
                </span>
              </li>
            ))}
          </ol>
        )}
      </PanelCard>
    </div>
  );
}
