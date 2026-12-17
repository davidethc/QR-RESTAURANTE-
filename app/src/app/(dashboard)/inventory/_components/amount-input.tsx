"use client";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * Campo de cantidad o dinero: teclado numérico, se selecciona al tocarlo y
 * lleva la medida (o el $) dentro, para que no haya duda de qué se escribe.
 * El valor es texto: se lee con `parseQuantity` ("2,5" y "1/2" valen).
 */
export function AmountInput({
  value,
  onChange,
  prefix,
  suffix,
  invalid,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "prefix"> & {
  value: string;
  onChange: (value: string) => void;
  prefix?: string;
  suffix?: string;
  invalid?: boolean;
}) {
  return (
    <span className={cn("relative block", className)}>
      {prefix && (
        <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-body text-muted-foreground">
          {prefix}
        </span>
      )}
      <Input
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        aria-invalid={invalid || undefined}
        className={cn("h-12 w-full text-body font-semibold tabular-nums", prefix && "pl-7", suffix && "pr-20")}
        {...props}
      />
      {suffix && (
        <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-body-sm text-muted-foreground">
          {suffix}
        </span>
      )}
    </span>
  );
}
