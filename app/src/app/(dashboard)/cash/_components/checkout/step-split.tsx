"use client";

import { useState } from "react";
import { ListChecks, Minus, Plus, Users, Wallet } from "lucide-react";
import { PayerFields, type PayerDraft } from "@/components/shared/payer-fields";
import { ChoiceCards } from "@/components/shared/choice-card";
import { PersonChips } from "@/components/shared/person-chips";
import { posPressable } from "@/components/shared/pos-tone";
import { cn, formatPrice } from "@/lib/utils";
import { SPLIT_MODE, type SplitMode } from "@/config/constants";
import type { SplitProgress } from "@/lib/split-progress";
import type { Bill } from "@/types/billing";
import { ChargeTicket } from "../charge-ticket";
import { StepFooter } from "./step-footer";

/**
 * Paso 2 · ¿Cómo pagan? Tres maneras con un dibujo y una línea que dice qué
 * pasa. En "Cuentas separadas" se escribe el nombre de la persona, se tocan
 * sus platos (o cuántos de cada uno) y se le cobra; después sigue la otra.
 * Ya elegidas, las tres tarjetas se encogen a una línea: lo que importa en
 * pantalla son los platos. Elegir aplica la división en la base al momento
 * (set_bill_split), así lo que se ve aquí es lo que cobrará el siguiente paso.
 */
export function StepSplit({
  bill,
  progress,
  pending,
  selectedUnits,
  remainingByItem,
  itemPayers,
  suggestedAmount,
  personNumber,
  payer,
  onPayer,
  onSelectUnits,
  onSelectAll,
  onChangeSplit,
  onBack,
  onNext,
}: {
  bill: Bill;
  progress: SplitProgress | null;
  pending: boolean;
  selectedUnits: Record<string, number>;
  remainingByItem: Record<string, number>;
  itemPayers?: Record<string, string[]>;
  suggestedAmount: number;
  /** 1 = la primera persona que paga de esta cuenta. */
  personNumber: number;
  payer: PayerDraft;
  onPayer: (next: PayerDraft) => void;
  onSelectUnits: (id: string, units: number) => void;
  onSelectAll: () => void;
  onChangeSplit: (mode: SplitMode, parts?: number) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const mode = bill.split_mode;
  const nothingPicked = mode === SPLIT_MODE.ITEMS && suggestedAmount <= 0;
  const nothingLeft = mode === SPLIT_MODE.ITEMS && Object.values(remainingByItem).every((n) => n <= 0);
  const who = payer.name.trim();
  const [changing, setChanging] = useState(false);

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 md:px-6">
        {mode === SPLIT_MODE.ITEMS && !changing ? (
          <div className="flex items-center gap-3">
            <ListChecks aria-hidden className="size-5 shrink-0 text-muted-foreground" />
            <h3 className="min-w-0 flex-1 text-lead font-semibold text-foreground">Cuentas separadas</h3>
            <button
              type="button"
              onClick={() => setChanging(true)}
              className={cn(posPressable, "min-h-11 rounded-button px-3 text-body-sm font-semibold text-muted-foreground underline underline-offset-4 hover:text-foreground")}
            >
              Cambiar forma de pago
            </button>
          </div>
        ) : (
          <>
            <h3 className="mb-3 text-lead font-semibold text-foreground">¿Cómo van a pagar?</h3>
            <ChoiceCards<SplitMode>
              label="Cómo van a pagar"
              size="md"
              value={mode}
              onChange={(v) => {
                setChanging(false);
                onChangeSplit(v);
              }}
              options={[
                {
                  value: SPLIT_MODE.NONE,
                  title: "Todo junto",
                  description: "Una persona paga la cuenta completa.",
                  icon: Wallet,
                  tone: "money-in",
                  meta: formatPrice(bill.balance),
                },
                {
                  value: SPLIT_MODE.ITEMS,
                  title: "Cuentas separadas",
                  description: "Cada persona paga sus platos, con su nombre y su nota.",
                  icon: ListChecks,
                  tone: "attention",
                },
                {
                  value: SPLIT_MODE.EQUAL,
                  title: "Partes iguales",
                  description: "Divides entre varias personas y cobras de a una.",
                  icon: Users,
                  tone: "info",
                },
              ]}
            />
          </>
        )}

        <div aria-busy={pending} className={cn("transition-opacity duration-150", mode === SPLIT_MODE.ITEMS && !changing ? "mt-3" : "mt-5", pending && "opacity-60")}>
          {mode === SPLIT_MODE.EQUAL && (
            <section aria-labelledby="split-parts" className="flex flex-col gap-4 rounded-card border border-border bg-card p-4">
              <div className="flex items-center justify-between gap-3">
                <h4 id="split-parts" className="text-body font-semibold text-foreground">
                  ¿Entre cuántas personas?
                </h4>
                <div className="flex items-center gap-2">
                  <StepperButton
                    label="Una persona menos"
                    disabled={pending || bill.split_parts <= 2 || (progress?.paidCount ?? 0) > 0}
                    onClick={() => onChangeSplit(SPLIT_MODE.EQUAL, bill.split_parts - 1)}
                  >
                    <Minus className="size-5" aria-hidden />
                  </StepperButton>
                  <output aria-live="polite" className="w-12 text-center font-display text-title font-semibold tabular-nums">
                    {bill.split_parts}
                  </output>
                  <StepperButton
                    label="Una persona más"
                    disabled={pending || bill.split_parts >= 50 || (progress?.paidCount ?? 0) > 0}
                    onClick={() => onChangeSplit(SPLIT_MODE.EQUAL, bill.split_parts + 1)}
                  >
                    <Plus className="size-5" aria-hidden />
                  </StepperButton>
                </div>
              </div>
              {progress && <PersonChips persons={progress.persons} />}
              <p className="text-meta text-muted-foreground">
                {progress?.current
                  ? `Ahora se cobra a la persona ${progress.current}. Después de cobrar, el sistema pasa a la siguiente.`
                  : "Ya pagaron todos."}
                {(progress?.paidCount ?? 0) > 0 && " Ya hay pagos: el número de personas queda fijo."}
              </p>
            </section>
          )}

          {nothingLeft && (
            <div className="flex flex-col items-start gap-3 rounded-card border border-attention-border bg-attention-soft p-4 text-attention-soft-foreground">
              <p className="text-body-sm">
                Todos los platos ya tienen quien los pague, pero faltan {formatPrice(bill.balance)} por cobrar.
              </p>
              <button
                type="button"
                disabled={pending}
                onClick={() => onChangeSplit(SPLIT_MODE.NONE)}
                className={cn(posPressable, "min-h-12 rounded-button border border-border bg-card px-4 text-body-sm font-semibold text-foreground")}
              >
                Cobrar lo que falta
              </button>
            </div>
          )}

          {mode === SPLIT_MODE.ITEMS && !nothingLeft && (
            <section aria-labelledby="split-items" className="flex flex-col gap-3">
              <h4 className="text-body font-semibold text-foreground">Persona {personNumber}: ¿a nombre de quién?</h4>
              <PayerFields value={payer} onChange={onPayer} />
              <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <h4 id="split-items" className="text-body font-semibold text-foreground">
                  {who ? `Toca los platos de ${who}` : "Toca los platos de esta persona"}
                </h4>
                <button
                  type="button"
                  onClick={onSelectAll}
                  className={cn(posPressable, "min-h-11 rounded-button border border-border bg-card px-4 text-body-sm font-semibold text-foreground hover:bg-muted")}
                >
                  Marcar todo lo que falta
                </button>
              </div>
              <ChargeTicket
                bill={bill}
                remainingByItem={remainingByItem}
                selectedUnits={selectedUnits}
                itemPayers={itemPayers}
                onSelectUnits={onSelectUnits}
                selectable
              />
            </section>
          )}
        </div>
      </div>

      <StepFooter
        primaryArrow
        onBack={onBack}
        hint={nothingPicked && !nothingLeft ? "Marca al menos un plato." : null}
        disabled={pending || nothingPicked || suggestedAmount <= 0}
        pending={pending}
        primaryLabel={
          <>
            {mode === SPLIT_MODE.ITEMS && who ? `Cobrar a ${who}` : "Continuar"} ·{" "}
            <span className="tabular-nums">{formatPrice(suggestedAmount)}</span>
          </>
        }
        onPrimary={onNext}
      />
    </>
  );
}

function StepperButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(posPressable, "flex size-12 items-center justify-center rounded-full border border-border bg-secondary text-foreground hover:bg-muted")}
    >
      {children}
    </button>
  );
}
