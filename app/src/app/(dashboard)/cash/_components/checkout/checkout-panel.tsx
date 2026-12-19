"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NO_PAYER, type PayerDraft } from "@/components/shared/payer-fields";
import { StepIndicator } from "@/components/shared/step-indicator";
import { useLiveEvents } from "@/app/(dashboard)/_components/staff-live-provider";
import { notify } from "@/lib/notifications";
import { formatPrice } from "@/lib/utils";
import { attendPaidBillCalls } from "@/lib/actions/waiter-calls";
import { closeBill, getBill, getBillPaymentContext, openBill, removeBillDiscount, setBillSplit } from "@/lib/actions/billing";
import { equalSplitProgress } from "@/lib/split-progress";
import { SPLIT_MODE, type SplitMode } from "@/config/constants";
import type { Bill, BillPaymentContext, RecordPaymentResult } from "@/types/billing";
import { placeWithName } from "@/lib/place-label";
import { chargeCount } from "@/lib/split-progress";
import { useChargeAmounts } from "../use-charge-amounts";
import { CheckoutHeader } from "./checkout-header";
import { StepAccount } from "./step-account";
import { StepSplit } from "./step-split";
import { StepMethod } from "./step-method";
import { StepDone, type LastPayment } from "./step-done";

export type CheckoutStep = "account" | "split" | "method" | "done";

const STEPS = [
  { id: "account", label: "Cuenta" },
  { id: "split", label: "¿Cómo pagan?" },
  { id: "method", label: "Método" },
  { id: "done", label: "Listo" },
];

const LIVE_SYNC_MS = 600;

/**
 * Cobro por pasos (Caja). Mismo flujo en el panel derecho de /cash y en la
 * hoja de cobro que abren Mesas y Pedidos (charge-sheet.tsx):
 *   1. Cuenta: qué se consumió, descuentos, pagos previos y saldo.
 *   2. ¿Cómo pagan?: todo junto, partes iguales (una persona a la vez) o
 *      cuentas separadas (cada quien sus platos, con su nombre y su nota). Casi siempre es "todo junto", así que "Cobrar" salta
 *      directo al método; dividir queda a un toque ("Dividir" abajo a la
 *      izquierda, el paso en la barra o "Cuentas separadas" en la cuenta).
 *   3. Método: efectivo (con teclado y vuelto), tarjeta o transferencia.
 *   4. Listo: confirmación y "Siguiente persona" si falta alguien.
 *
 * Todo el dinero lo calculan las RPCs (open_bill, set_bill_split,
 * record_payment[s]); aquí solo se pinta lo que devuelven y se arma el
 * siguiente pago. El saldo y quién pagó quedan siempre visibles arriba.
 */
export function CheckoutPanel({
  tableSessionId,
  fallbackLabel,
  canManage,
  onBillChange,
  onSettled,
  onClose,
}: {
  tableSessionId: string;
  fallbackLabel: string;
  /** OWNER/ADMIN: descuentos, anular pagos, cancelar ventas. */
  canManage: boolean;
  /** Avisa cada cambio de la cuenta (para refrescar la lista sin esperar). */
  onBillChange?: (bill: Bill) => void;
  /** La cuenta quedó CLOSED y quien cobra tocó "Listo". */
  onSettled?: () => void;
  /** Cerrar el panel/hoja sin terminar. */
  onClose?: () => void;
}) {
  const [bill, setBillState] = useState<Bill | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<CheckoutStep>("account");
  const [context, setContext] = useState<BillPaymentContext | null>(null);
  const [selectedUnits, setSelectedUnits] = useState<Record<string, number>>({});
  const [payer, setPayer] = useState<PayerDraft>(NO_PAYER);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [lastPayment, setLastPayment] = useState<LastPayment | null>(null);
  const [splitPending, startSplit] = useTransition();
  const [closePending, startClose] = useTransition();
  const [removePending, startRemove] = useTransition();

  const setBill = useCallback(
    (next: Bill) => {
      setBillState(next);
      onBillChange?.(next);
    },
    [onBillChange]
  );

  const load = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    openBill(tableSessionId).then((r) => {
      setLoading(false);
      if (!r.ok) {
        setLoadError(r.error);
        return;
      }
      setBillState(r.data);
    });
  }, [tableSessionId]);

  useEffect(() => {
    // Sincroniza con la RPC openBill (sistema externo): marcar `loading`
    // antes de la red es parte de esa sincronización.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  // El mesero sigue atendiendo mientras la cuenta está abierta aquí: si agrega,
  // cambia o quita un plato, se relee para no cobrar el total de antes.
  const current = useRef({ bill, step });
  useEffect(() => {
    current.current = { bill, step };
  });
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => clearTimeout(syncTimer.current ?? undefined), []);
  useLiveEvents(["orders", "bills"], () => {
    if (syncTimer.current) return;
    syncTimer.current = setTimeout(async () => {
      syncTimer.current = null;
      const before = current.current.bill;
      if (!before || before.status !== "OPEN" || current.current.step === "done") return;
      const r = await getBill(before.id);
      const now = current.current;
      if (!r.ok || !now.bill || now.step === "done") return;
      const samePayments = r.data.payments.length === now.bill.payments.length;
      // Al elegir el método, un pago nuevo es casi siempre el propio: lo trae
      // su respuesta, que además lleva a "Listo".
      if (now.step === "method" && !samePayments) return;
      const changed = r.data.total !== now.bill.total;
      if (changed || !samePayments || JSON.stringify(r.data.orders) !== JSON.stringify(now.bill.orders)) setBill(r.data);
      if (!changed) return;
      setSelectedUnits({});
      if (now.step === "account") return;
      notify.warning(`La cuenta cambió: ahora son ${formatPrice(r.data.total)}`);
      if (now.step === "method") setStep("account");
    }, LIVE_SYNC_MS);
  });

  const billId = bill?.id;
  const paymentsCount = bill?.payments.length ?? 0;
  useEffect(() => {
    if (!billId) return;
    let alive = true;
    getBillPaymentContext(billId).then((r) => {
      if (alive && r.ok) setContext(r.data);
    });
    return () => {
      alive = false;
    };
  }, [billId, paymentsCount]);

  const { remainingByItem, paymentItems, suggestedAmount } = useChargeAmounts(bill, selectedUnits);
  const progress = useMemo(
    () =>
      bill && bill.split_mode === SPLIT_MODE.EQUAL
        ? equalSplitProgress(bill.total, bill.split_parts, bill.paid_total)
        : null,
    [bill]
  );

  if (loading && !bill) {
    return (
      <div className="flex h-full min-h-64 items-center justify-center" role="status">
        <Loader2 className="size-7 animate-spin text-muted-foreground" aria-hidden />
        <span className="sr-only">Cargando la cuenta…</span>
      </div>
    );
  }

  if (loadError || !bill) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <p role="alert" className="text-body text-money-out-soft-foreground">
          {loadError ?? "No se pudo abrir la cuenta."}
        </p>
        <Button variant="outline" className="h-12 px-5" onClick={load}>
          <RotateCcw aria-hidden /> Reintentar
        </Button>
      </div>
    );
  }

  const blockedReason =
    bill.status === "VOID"
      ? "Cuenta anulada: no se puede cobrar."
      : context?.allOrdersCancelled
        ? "Todos los pedidos se cancelaron: no hay nada que cobrar."
        : null;

  function changeSplit(mode: SplitMode, parts?: number) {
    if (!bill) return;
    const nextParts = parts ?? (mode === SPLIT_MODE.EQUAL ? Math.max(2, bill.split_parts || 2) : 1);
    if (mode === bill.split_mode && nextParts === bill.split_parts) return;
    startSplit(async () => {
      const r = await setBillSplit({ billId: bill.id, mode, parts: nextParts });
      if (!r.ok) {
        notify.error(r.error);
        return;
      }
      setBill(r.data);
      setSelectedUnits({});
      if (mode === SPLIT_MODE.NONE) setPayer(NO_PAYER);
    });
  }

  function handlePaid(result: RecordPaymentResult, info: Pick<LastPayment, "amount" | "tip" | "methodLabel" | "payerName">) {
    setBill(result.bill);
    setSelectedUnits({});
    setPayer(NO_PAYER);
    setIdempotencyKey(crypto.randomUUID());
    setLastPayment({
      ...info,
      change: result.change_amount ?? 0,
      replayed: result.replayed,
      paymentId: result.payment_id || null,
      separate: result.bill.split_mode !== SPLIT_MODE.NONE,
    });
    if (result.payer_failed) {
      notify.error("El pago quedó cobrado, pero no se guardó el nombre: la nota sale a consumidor final.");
    }
    if (result.bill.status === "PAID" || result.bill.status === "CLOSED") {
      void attendPaidBillCalls(tableSessionId);
    }
    setStep("done");
  }

  function handleClose() {
    if (!bill) return;
    startClose(async () => {
      const r = await closeBill(bill.id);
      if (!r.ok) {
        notify.error(r.error);
        return;
      }
      setBill(r.data);
      notify.success("Cuenta cerrada");
    });
  }

  function handleRemoveDiscount(discountId: string) {
    startRemove(async () => {
      const r = await removeBillDiscount({ discountId });
      if (!r.ok) {
        notify.error(r.error);
        return;
      }
      setBill(r.data);
      notify.success("Descuento retirado");
    });
  }

  const placeName = bill.place_label ? placeWithName(bill) : fallbackLabel;
  // Si la cuenta ya está pagada o cerrada, la confirmación es el único paso útil.
  const effectiveStep: CheckoutStep =
    bill.status === "CLOSED" && step !== "done" ? "done" : step;

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <CheckoutHeader bill={bill} placeName={placeName} progress={progress} onClose={onClose} />

      {!blockedReason && bill.status === "OPEN" && (
        <div className="border-b border-border bg-card px-4 py-1 md:px-6">
          <StepIndicator
            steps={STEPS}
            current={effectiveStep}
            onStepClick={(id) => effectiveStep !== "done" && setStep(id as CheckoutStep)}
          />
        </div>
      )}

      <div key={effectiveStep} className="flex min-h-0 flex-1 flex-col animate-pos-step motion-reduce:animate-none">
        {effectiveStep === "account" && (
          <StepAccount
            bill={bill}
            context={context}
            canManage={canManage}
            blockedReason={blockedReason}
            closePending={closePending}
            removePending={removePending}
            onBillChange={(b) => {
              setBill(b);
              setSelectedUnits({});
              setIdempotencyKey(crypto.randomUUID());
            }}
            onRemoveDiscount={handleRemoveDiscount}
            onCloseBill={handleClose}
            onNext={() => setStep(bill.split_mode === SPLIT_MODE.NONE ? "method" : "split")}
            onSeparate={() => {
              if (bill.split_mode === SPLIT_MODE.NONE) changeSplit(SPLIT_MODE.ITEMS);
              setStep("split");
            }}
          />
        )}
        {effectiveStep === "split" && (
          <StepSplit
            bill={bill}
            progress={progress}
            pending={splitPending}
            selectedUnits={selectedUnits}
            remainingByItem={remainingByItem}
            itemPayers={context?.itemPayers}
            suggestedAmount={suggestedAmount}
            personNumber={chargeCount(bill) + 1}
            payer={payer}
            onPayer={setPayer}
            onSelectUnits={(id, units) => setSelectedUnits((prev) => ({ ...prev, [id]: units }))}
            onSelectAll={() => setSelectedUnits(remainingByItem)}
            onChangeSplit={changeSplit}
            onBack={() => setStep("account")}
            onNext={() => setStep("method")}
          />
        )}
        {effectiveStep === "method" && (
          <StepMethod
            bill={bill}
            suggestedAmount={suggestedAmount}
            paymentItems={paymentItems}
            idempotencyKey={idempotencyKey}
            preferred={context}
            payer={payer}
            onPayer={progress ? setPayer : undefined}
            personLabel={
              progress?.current
                ? `Persona ${progress.current} de ${bill.split_parts}`
                : bill.split_mode === SPLIT_MODE.ITEMS
                  ? payer.name.trim() || `Persona ${chargeCount(bill) + 1}`
                  : null
            }
            onBack={() => setStep("split")}
            backLabel={bill.split_mode === SPLIT_MODE.NONE ? "Dividir" : undefined}
            onPaid={handlePaid}
          />
        )}
        {effectiveStep === "done" && (
          <StepDone
            bill={bill}
            context={context}
            last={lastPayment}
            progress={progress}
            closePending={closePending}
            onCloseBill={handleClose}
            onBillChange={canManage ? setBill : undefined}
            onNextPerson={() => {
              setLastPayment(null);
              setStep(bill.split_mode === SPLIT_MODE.ITEMS ? "split" : "method");
            }}
            onFinish={() => {
              setLastPayment(null);
              if (bill.status === "CLOSED") onSettled?.();
              else setStep("account");
            }}
          />
        )}
      </div>
    </div>
  );
}
