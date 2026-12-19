import Link from "next/link";
import { CalendarDays, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const ICON_COLOR = {
  violet: "bg-[#E3E1F1] text-[#322E6B]",
  blue: "bg-[#E8EFFD] text-[#155EEF]",
  green: "bg-money-in-soft text-money-in",
  red: "bg-money-out-soft text-money-out",
} as const;

export type SalesKpi = {
  label: string;
  value: string;
  icon: LucideIcon;
  color: keyof typeof ICON_COLOR;
  /** De qué periodo es la cifra. */
  foot: string;
  href?: string;
};

/** Las cifras del periodo en tarjetas blancas; si lleva a otra pantalla, toda la tarjeta se toca. */
export function SalesKpis({ kpis }: { kpis: SalesKpi[] }) {
  return (
    <section aria-label="Resumen del periodo" className={cn("grid grid-cols-2 gap-3 sm:gap-4", kpis.length > 3 ? "xl:grid-cols-4" : "lg:grid-cols-3")}>
      {kpis.map(({ icon: Icon, ...k }) => {
        const body = (
          <>
            <span className="flex flex-wrap items-center gap-3 sm:gap-4">
              <span aria-hidden className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl sm:size-12", ICON_COLOR[k.color])}>
                <Icon className="size-[1.375rem]" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-body-sm text-muted-foreground">{k.label}</span>
                <span className="text-title leading-tight font-bold tabular-nums text-foreground sm:text-display">{k.value}</span>
              </span>
            </span>
            <span className="mt-auto flex items-center gap-1.5 border-t border-border pt-3 text-meta text-muted-foreground">
              <CalendarDays className="size-3.5 shrink-0" aria-hidden />
              {k.foot}
            </span>
          </>
        );
        const className = "flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5";
        return k.href ? (
          <Link
            key={k.label}
            href={k.href}
            className={cn(className, "transition-[border-color,box-shadow] duration-150 hover:border-border-strong hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none")}
          >
            {body}
          </Link>
        ) : (
          <article key={k.label} className={className}>
            {body}
          </article>
        );
      })}
    </section>
  );
}
