"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, Loader2, ReceiptText, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChipGroup } from "@/components/shared/chip-group";
import { ChoiceCards } from "@/components/shared/choice-card";
import { toneSoft } from "@/components/shared/pos-tone";
import { createExpense } from "@/lib/actions/inventory";
import { EXPENSE_CATEGORIES, EXPENSE_LABEL, parseMoney } from "@/lib/inventory";
import { notify } from "@/lib/notifications";
import { newRequestId } from "@/lib/request-id";
import { cn, formatPrice } from "@/lib/utils";
import type { ExpenseCategory } from "@/types/inventory";
import { AmountInput } from "../../inventory/_components/amount-input";

/** Registrar un gasto: en qué, cuánto, con qué se pagó y cuándo. */
export function ExpenseDialog({
  restaurantId,
  today,
  open,
  onOpenChange,
}: {
  restaurantId: string;
  /** Día de trabajo actual del restaurante (YYYY-MM-DD). */
  today: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[94dvh] gap-5 overflow-y-auto p-5 sm:max-w-lg" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2 text-title-sm">
            <ReceiptText className="size-5" aria-hidden /> Registrar gasto
          </DialogTitle>
          <DialogDescription className="text-body-sm">
            Lo que pagas y no entra al inventario: sueldos, luz, gas, arriendo.
          </DialogDescription>
        </DialogHeader>
        {open && <ExpenseForm restaurantId={restaurantId} today={today} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function ExpenseForm({ restaurantId, today, onDone }: { restaurantId: string; today: string; onDone: () => void }) {
  const router = useRouter();
  const [category, setCategory] = useState<ExpenseCategory | null>(null);
  const [amountText, setAmountText] = useState("");
  const [paidWith, setPaidWith] = useState<"cash" | "transfer" | null>(null);
  const [day, setDay] = useState(today);
  const [note, setNote] = useState("");
  const [key] = useState(() => newRequestId());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amount = parseMoney(amountText) ?? 0;
  const missing = !category
    ? "Elige en qué se gastó"
    : !(amount > 0)
      ? "Escribe cuánto fue"
      : !paidWith
        ? "Elige con qué se pagó"
        : !day
          ? "Elige qué día"
          : category === "otros" && note.trim().length < 3
            ? "Escribe de qué fue"
            : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (missing || pending || !category || !paidWith) return;
    setPending(true);
    setError(null);
    const r = await createExpense({
      restaurantId,
      category,
      amount,
      paidWith,
      spentOn: day,
      description: note.trim() || null,
      idempotencyKey: key,
    });
    setPending(false);
    if (!r.ok) return setError(r.error);
    notify.success(`${EXPENSE_LABEL[category]}: ${formatPrice(amount)} registrado`);
    onDone();
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <fieldset>
        <legend className="mb-2 text-body font-semibold text-foreground">¿En qué?</legend>
        <ChipGroup label="En qué se gastó" value={category} onChange={setCategory} options={EXPENSE_CATEGORIES} />
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="expense-amount" className="mb-1.5 block text-body-sm font-semibold">¿Cuánto?</Label>
          <AmountInput id="expense-amount" value={amountText} onChange={setAmountText} prefix="$" placeholder="0,00" invalid={amountText.trim() !== "" && !(amount > 0)} />
        </div>
        <div>
          <Label htmlFor="expense-day" className="mb-1.5 block text-body-sm font-semibold">¿Qué día?</Label>
          <Input id="expense-day" type="date" max={today} value={day} onChange={(e) => setDay(e.target.value)} className="h-12 text-body" />
        </div>
      </div>
      <ChoiceCards
        label="¿Con qué se pagó?"
        size="md"
        columns={2}
        value={paidWith}
        onChange={setPaidWith}
        options={[
          { value: "cash", title: "Con la caja", description: "Sale del efectivo de hoy.", icon: Wallet, tone: "money-out" },
          { value: "transfer", title: "Transferencia", description: "O dinero de fuera de la caja.", icon: ArrowRightLeft, tone: "info" },
        ]}
      />
      <div>
        <Label htmlFor="expense-note" className="mb-1.5 block text-body-sm font-semibold">
          Nota{category === "otros" ? "" : " (opcional)"}
        </Label>
        <Input id="expense-note" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej: planilla de diciembre" className="h-12 text-body" />
      </div>
      {(error || missing) && (
        <p role={error ? "alert" : "status"} className={cn(error ? cn("rounded-control border px-3 py-2 text-body-sm", toneSoft["money-out"]) : "text-center text-body-sm font-medium text-attention-soft-foreground")}>
          {error ?? missing}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="h-14 px-5 text-body font-semibold" onClick={onDone} disabled={pending}>
          Cancelar
        </Button>
        <Button type="submit" className="h-14 flex-1 text-lead font-semibold" disabled={!!missing || pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden />} Guardar{amount > 0 ? ` ${formatPrice(amount)}` : " gasto"}
        </Button>
      </div>
    </form>
  );
}
