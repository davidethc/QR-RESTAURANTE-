"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Equal, Plus, ReceiptText, Trash2, TriangleAlert, UtensilsCrossed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { toneSoft, toneText } from "@/components/shared/pos-tone";
import { voidExpense } from "@/lib/actions/inventory";
import { EXPENSE_LABEL, formatDay, formatNumber } from "@/lib/inventory";
import { cn, formatPrice } from "@/lib/utils";
import type { ProfitReport } from "@/types/inventory";
import { TodaySection } from "../../today/_components/today-blocks";
import { ExpenseDialog } from "./expense-dialog";

const SHOWN_DISHES = 12;

/** Ganancias: la cuenta completa, de lo vendido a lo que de verdad queda. */
export function ProfitSummary({ restaurantId, report: r }: { restaurantId: string; report: ProfitReport }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [allDishes, setAllDishes] = useState(false);

  const dishes = allDishes ? r.products : r.products.slice(0, SHOWN_DISHES);
  const noCosts = r.sold > 0 && r.cost === 0;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section aria-label="Cuenta del periodo" className="overflow-hidden rounded-card border border-border bg-card shadow-sm">
        <dl className="divide-y divide-border">
          <Line label="Vendido" hint="Cuentas cobradas" value={r.sold} />
          <Line label="Lo que costó la comida" hint="Según las recetas y tus compras" value={-r.cost} />
          {r.count_difference !== 0 && (
            <Line label={r.count_difference < 0 ? "Faltó en el conteo" : "Sobró en el conteo"} hint="Diferencia con lo que decía el sistema" value={r.count_difference} />
          )}
          <Line label="Gastos" hint="Sueldos, luz, gas y demás" value={-r.expenses_total} />
        </dl>
        <div className={cn("flex items-center gap-3 border-t-2 px-4 py-4", toneSoft[r.profit < 0 ? "money-out" : "money-in"])}>
          <Equal className="size-5 shrink-0" aria-hidden />
          <span className="flex-1 text-lead font-semibold">{r.profit < 0 ? "Pérdida" : "Te queda"}</span>
          <span className="text-title-lg font-semibold tabular-nums">{formatPrice(Math.abs(r.profit))}</span>
        </div>
        {(noCosts || r.uncosted_sold > 0 || r.loose_supplier_payments > 0) && (
          <ul className="flex flex-col gap-2 border-t border-border p-4 text-body-sm text-muted-foreground">
            {noCosts ? (
              <Note>
                Todavía no sabemos cuánto cuesta la comida, así que la ganancia sale más alta de lo real. Se arregla con las recetas y las compras en{" "}
                <NoteLink href="/inventory">Inventario</NoteLink>.
              </Note>
            ) : (
              r.uncosted_sold > 0 && (
                <Note>
                  {formatPrice(r.uncosted_sold)} son de platos sin costo (los que no descuentan o les falta una compra): ahí no se resta nada.
                </Note>
              )
            )}
            {r.loose_supplier_payments > 0 && (
              <Note>
                Se pagaron {formatPrice(r.loose_supplier_payments)} a proveedores desde Caja sin registrar la compra. Regístrala en{" "}
                <NoteLink href="/inventory/compras">Compras</NoteLink> para que suba el stock.
              </Note>
            )}
          </ul>
        )}
      </section>

      <TodaySection
        id="profit-expenses"
        title="Gastos"
        icon={ReceiptText}
        aside={
          <Button size="sm" className="h-11 px-4 font-semibold" onClick={() => setAdding(true)}>
            <Plus aria-hidden /> Registrar gasto
          </Button>
        }
      >
        {r.expenses.length === 0 && r.loose_cash_expenses === 0 ? (
          <p className="px-4 py-5 text-body-sm text-muted-foreground">No hay gastos en este periodo.</p>
        ) : (
          <ul className="divide-y divide-border">
            {r.expenses.map((e) => (
              <li key={e.id} className="flex items-center gap-2 py-1.5 pl-4 pr-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body font-medium text-foreground">{EXPENSE_LABEL[e.category]}</p>
                  <p className="truncate text-meta text-muted-foreground">
                    {formatDay(e.spent_on)} · {e.paid_with === "cash" ? "Con la caja" : "Transferencia"}
                    {e.description && ` · ${e.description}`}
                  </p>
                </div>
                <span className="text-body font-semibold tabular-nums text-foreground">{formatPrice(e.amount)}</span>
                <ConfirmDialog
                  trigger={
                    <Button variant="ghost" size="icon" className="size-11 text-muted-foreground" aria-label={`Anular gasto de ${EXPENSE_LABEL[e.category]}`}>
                      <Trash2 aria-hidden />
                    </Button>
                  }
                  title="¿Anular este gasto?"
                  description={`${EXPENSE_LABEL[e.category]}, ${formatPrice(e.amount)}. ${e.paid_with === "cash" ? "El dinero vuelve a la caja abierta." : "Deja de restarse de la ganancia."}`}
                  confirmLabel="Anular gasto"
                  destructive
                  action={() => voidExpense(e.id)}
                  successMessage="Gasto anulado"
                  onSuccess={() => router.refresh()}
                />
              </li>
            ))}
            {r.loose_cash_expenses > 0 && (
              <li className="flex items-center gap-2 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-body font-medium text-foreground">Gastos de caja sin categoría</p>
                  <p className="text-meta text-muted-foreground">De antes de que existieran las categorías</p>
                </div>
                <span className="text-body font-semibold tabular-nums text-foreground">{formatPrice(r.loose_cash_expenses)}</span>
              </li>
            )}
          </ul>
        )}
      </TodaySection>

      <TodaySection id="profit-dishes" title="Qué platos dejan más" icon={UtensilsCrossed} className="lg:col-span-2">
        {r.products.length === 0 ? (
          <p className="px-4 py-5 text-body-sm text-muted-foreground">Todavía no hay ventas cobradas en este periodo.</p>
        ) : (
          <>
            <table className="w-full text-body-sm">
              <thead>
                <tr className="border-b border-border text-left text-meta text-muted-foreground">
                  <th scope="col" className="px-4 py-2 font-medium">Plato</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Vendidos</th>
                  <th scope="col" className="hidden px-2 py-2 text-right font-medium sm:table-cell">Vendido</th>
                  <th scope="col" className="hidden px-2 py-2 text-right font-medium sm:table-cell">Costó</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">Dejó</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {dishes.map((d) => (
                  <tr key={d.name}>
                    <td className="max-w-0 truncate px-4 py-2.5 font-medium text-foreground sm:w-2/5">{d.name}</td>
                    <td className="px-2 py-2.5 text-right text-muted-foreground">{formatNumber(d.quantity)}</td>
                    <td className="hidden px-2 py-2.5 text-right text-foreground sm:table-cell">{formatPrice(d.sold)}</td>
                    <td className="hidden px-2 py-2.5 text-right text-muted-foreground sm:table-cell">{d.cost === null ? "—" : formatPrice(d.cost)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right">
                      {d.profit === null ? (
                        <span className="text-muted-foreground">Sin costo</span>
                      ) : (
                        <span className={cn("font-semibold", toneText[d.profit < 0 ? "money-out" : "money-in"])}>
                          {formatPrice(d.profit)}
                          {d.margin !== null && <span className="ml-1.5 text-caption font-medium">{Math.round(d.margin)}%</span>}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {r.products.length > SHOWN_DISHES && (
              <button type="button" onClick={() => setAllDishes((v) => !v)} className="min-h-12 w-full border-t border-border text-body-sm font-semibold text-primary hover:bg-muted/60">
                {allDishes ? "Ver menos" : `Ver los ${r.products.length} platos`}
              </button>
            )}
          </>
        )}
      </TodaySection>

      <ExpenseDialog restaurantId={restaurantId} today={r.to} open={adding} onOpenChange={setAdding} />
    </div>
  );
}

function Line({ label, hint, value }: { label: string; hint: string; value: number }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <dt className="min-w-0 flex-1">
        <span className="block text-body font-medium text-foreground">{label}</span>
        <span className="block text-meta text-muted-foreground">{hint}</span>
      </dt>
      <dd className={cn("text-title-sm font-semibold tabular-nums", value < 0 ? toneText["money-out"] : "text-foreground")}>
        {value < 0 && "− "}
        {formatPrice(Math.abs(value))}
      </dd>
    </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-2">
      <TriangleAlert className={cn("mt-0.5 size-4 shrink-0", toneText.attention)} aria-hidden />
      <span>{children}</span>
    </li>
  );
}

function NoteLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="font-semibold text-primary underline-offset-2 hover:underline">
      {children}
    </Link>
  );
}
