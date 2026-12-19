"use client";

import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Campo de una sola línea con su rótulo adentro: cabe en el pie de una comanda. */
export function InlineField({
  icon: Icon,
  label,
  className,
  onChange,
  ...input
}: {
  icon: LucideIcon;
  label: string;
  onChange: (value: string) => void;
} & Omit<React.ComponentProps<"input">, "onChange">) {
  return (
    <label
      className={cn(
        "flex min-h-12 items-center gap-2 rounded-control border border-border bg-background px-3 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30",
        className
      )}
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="shrink-0 text-body-sm font-semibold text-foreground">{label}</span>
      <input
        autoComplete="off"
        placeholder="Opcional"
        {...input}
        onChange={(e) => onChange(e.target.value)}
        className="min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-muted-foreground"
      />
    </label>
  );
}
