"use client";

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PANEL_RANGES, type PanelRange } from "@/lib/panel";
import { cn } from "@/lib/utils";

/** Periodo: vive en la dirección (`?range=`) para que la página recalcule todo en el servidor. */
export function RangeSelect({ value, className }: { value: PanelRange; className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();

  function change(next: string) {
    const query = new URLSearchParams(params);
    if (next === "hoy") query.delete("range");
    else query.set("range", next);
    const q = query.toString();
    start(() => router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false }));
  }

  return (
    <Select value={value} onValueChange={change}>
      <SelectTrigger
        aria-label="Periodo"
        aria-busy={pending}
        className={cn("h-11 min-w-48 rounded-button border-border bg-card px-3 text-body-sm font-semibold shadow-sm data-[size=default]:h-11", pending && "opacity-60", className)}
      >
        <span className="flex items-center gap-2">
          <CalendarDays className="size-4 text-muted-foreground" aria-hidden />
          <SelectValue />
        </span>
      </SelectTrigger>
      <SelectContent>
        {PANEL_RANGES.map((r) => (
          <SelectItem key={r.value} value={r.value} className="min-h-11">
            {r.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function RefreshButton({ label = true }: { label?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      className={cn("h-11 bg-card font-semibold", label ? "px-4" : "w-11 px-0")}
      aria-label="Actualizar"
      disabled={pending}
      onClick={() => start(() => router.refresh())}
    >
      <RefreshCw className={cn(pending && "animate-spin motion-reduce:animate-none")} aria-hidden />
      {label && "Actualizar"}
    </Button>
  );
}
