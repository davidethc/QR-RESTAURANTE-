"use client";

import { UserRound } from "lucide-react";
import { cn } from "@/lib/utils";

/** "A nombre de" de una mesa: sale en la comanda, en Mesas y en Caja. */
export function NameForField({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "flex min-h-12 items-center gap-2 rounded-control border border-border bg-background px-3 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30",
        className
      )}
    >
      <UserRound className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="shrink-0 text-body-sm font-semibold text-foreground">A nombre de</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={40}
        autoComplete="off"
        autoCapitalize="words"
        placeholder="Opcional"
        className="min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-muted-foreground"
      />
    </label>
  );
}
