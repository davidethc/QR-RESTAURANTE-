"use client";

import { posPressable } from "@/components/shared/pos-tone";
import { cn } from "@/lib/utils";

/** Opciones como fichas grandes (radiogroup): una sola elegida. */
export function ChipGroup<T extends string>({
  label,
  value,
  options,
  onChange,
  size = "md",
}: {
  label: string;
  value: T | null;
  options: { value: T; label: string; icon?: React.ComponentType<{ className?: string }> }[];
  onChange: (value: T) => void;
  size?: "sm" | "md";
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              posPressable,
              "flex items-center gap-1.5 rounded-full border font-semibold",
              size === "md" ? "min-h-11 px-4 text-body-sm" : "min-h-9 px-3 text-meta",
              active ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground hover:border-border-strong"
            )}
          >
            {o.icon && <o.icon className="size-4" aria-hidden />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
