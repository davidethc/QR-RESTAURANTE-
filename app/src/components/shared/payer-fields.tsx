"use client";

import { IdCard, UserRound } from "lucide-react";
import { InlineField } from "@/components/shared/inline-field";
import { cn } from "@/lib/utils";

export interface PayerDraft {
  name: string;
  taxId: string;
}

export const NO_PAYER: PayerDraft = { name: "", taxId: "" };

/** A nombre de quién sale la nota de venta de esta persona. */
export function PayerFields({
  value,
  onChange,
  className,
}: {
  value: PayerDraft;
  onChange: (next: PayerDraft) => void;
  className?: string;
}) {
  return (
    <div className={cn("grid gap-2 sm:grid-cols-2", className)}>
      <InlineField
        icon={UserRound}
        label="A nombre de"
        placeholder="Ej.: Ana"
        maxLength={80}
        autoCapitalize="words"
        value={value.name}
        onChange={(name) => onChange({ ...value, name })}
      />
      <InlineField
        icon={IdCard}
        label="Cédula o RUC"
        inputMode="numeric"
        maxLength={20}
        value={value.taxId}
        onChange={(taxId) => onChange({ ...value, taxId })}
      />
    </div>
  );
}
