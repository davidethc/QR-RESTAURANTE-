import Link from "next/link";
import { ArrowRight, CalendarDays, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Piezas del panel de Hoy: tarjetas de color, tarjetas de alerta, fichas y bloques de contenido. */

const KPI_COLOR = {
  violet: "[background:var(--panel-violet)]",
  amber: "[background:var(--panel-amber)]",
  green: "[background:var(--panel-green)]",
  red: "[background:var(--panel-red)]",
} as const;

/** Tarjeta grande de color: periodo, cifra y a dónde ir a ver el detalle. */
export function KpiCard({
  color,
  icon: Icon,
  period,
  label,
  count,
  value,
  href,
}: {
  color: keyof typeof KPI_COLOR;
  icon: LucideIcon;
  period: string;
  label: string;
  count: string;
  value: string;
  href: string;
}) {
  return (
    <article className={cn("relative isolate flex min-h-44 flex-col overflow-hidden rounded-2xl px-5 pt-4 pb-5 text-white sm:min-h-52 sm:px-6 sm:pb-6 shadow-md", KPI_COLOR[color])}>
      <span aria-hidden className="pointer-events-none absolute -top-14 -right-10 -z-10 size-44 rounded-full bg-white/8" />
      <span aria-hidden className="pointer-events-none absolute right-6 bottom-10 -z-10 size-18 rounded-full bg-white/8" />
      <div className="flex items-start justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/80 px-2.5 py-0.5 text-caption font-semibold whitespace-nowrap">
          <CalendarDays className="size-3.5" aria-hidden />
          {period}
        </span>
        <span aria-hidden className="flex size-13 shrink-0 items-center justify-center rounded-full bg-white/18">
          <Icon className="size-6" />
        </span>
      </div>
      <h2 className="mt-2 text-body-sm font-bold uppercase">
        {label} <small className="text-caption font-semibold normal-case text-white/90">({count})</small>
      </h2>
      <p className="mt-0.5 mb-4 text-[2rem] leading-tight font-bold tracking-tight tabular-nums">{value}</p>
      <Link
        href={href}
        aria-label={`Ver detalles de ${label.toLowerCase()}`}
        className="mt-auto flex h-11 items-center justify-center gap-2 rounded-full bg-white/18 text-body-sm font-semibold transition-colors duration-150 hover:bg-white/28 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        Ver detalles <ArrowRight className="size-4" aria-hidden />
      </Link>
    </article>
  );
}

const MINI_COLOR = {
  violet: "bg-[#E3E1F1] text-[#322E6B]",
  red: "bg-money-out-soft text-money-out",
  teal: "bg-[#E7F4F2] text-[#0B7267]",
  orange: "bg-[#FFEDDD] text-[#BF4413]",
} as const;

export type MiniFigure = { value: string; label: string; tone?: "warn" | "danger" };

/** Tarjeta blanca de alerta: una o dos cifras, su icono y un enlace para resolverla. */
export function MiniCard({
  figures,
  icon: Icon,
  color,
  note,
  href,
  cta,
}: {
  figures: MiniFigure[];
  icon: LucideIcon;
  color: keyof typeof MINI_COLOR;
  note: string;
  href: string;
  cta: string;
}) {
  return (
    <article className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-6 pt-6 pb-2">
      <div className="flex items-start justify-between gap-3">
        <div className={cn("grid min-w-0 flex-1", figures.length > 1 && "grid-cols-2")}>
          {figures.map((f, i) => (
            <p key={f.label} className={cn("flex min-w-0 flex-col gap-1", i > 0 && "border-l border-border pl-4")}>
              <strong
                className={cn(
                  "text-title-lg leading-tight font-bold tabular-nums",
                  f.tone === "danger" ? "text-money-out" : f.tone === "warn" ? "text-[#BF4413]" : "text-foreground"
                )}
              >
                {f.value}
              </strong>
              <span className={figures.length > 1 ? "text-body-sm text-muted-foreground" : "text-body text-foreground"}>{f.label}</span>
            </p>
          ))}
        </div>
        <span aria-hidden className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", MINI_COLOR[color])}>
          <Icon className="size-5" />
        </span>
      </div>
      <footer className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-1 text-body-sm text-muted-foreground">
        <span className="min-w-0 truncate">{note}</span>
        <CardLink href={href}>{cta}</CardLink>
      </footer>
    </article>
  );
}

export function CardLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="flex min-h-11 shrink-0 items-center rounded-sm font-semibold text-foreground underline underline-offset-4 hover:text-primary">
      {children}
    </Link>
  );
}

const BADGE_COLOR = {
  amber: "bg-attention-soft text-attention-soft-foreground",
  green: "bg-money-in-soft text-money-in",
  violet: "bg-[#F1F0F8] text-[#322E6B]",
} as const;

/** Bloque blanco de contenido, con título y (si tiene) insignia y enlace. */
export function PanelCard({
  title,
  detail,
  icon: Icon,
  color = "violet",
  link,
  className,
  children,
}: {
  title: string;
  detail?: string;
  icon?: LucideIcon;
  color?: keyof typeof BADGE_COLOR;
  link?: { href: string; label: string };
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className={cn("flex min-w-0 flex-col gap-4 rounded-[1.25rem] border border-border bg-card p-4 sm:p-6", className)}>
      <header className="flex items-start gap-3">
        {Icon && (
          <span aria-hidden className={cn("flex size-10 shrink-0 items-center justify-center rounded-full", BADGE_COLOR[color])}>
            <Icon className="size-[1.125rem]" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="text-title-sm leading-snug font-bold text-foreground">{title}</h2>
          {detail && <p className="text-body-sm text-muted-foreground">{detail}</p>}
        </div>
        {link && (
          <div className="-mt-2 text-body-sm">
            <CardLink href={link.href}>{link.label}</CardLink>
          </div>
        )}
      </header>
      {children}
    </section>
  );
}

const FACT_COLOR = {
  neutral: "text-foreground",
  violet: "text-[#4B4596]",
  blue: "text-[#155EEF]",
  red: "text-money-out",
  green: "text-[#065F46]",
  orange: "text-[#BF4413]",
} as const;

export type Fact = { label: string; value: string; icon: LucideIcon; color: keyof typeof FACT_COLOR };

/** Seis cifras sueltas del día, cada una en su cuadrito. */
export function FactGrid({ facts }: { facts: Fact[] }) {
  return (
    <ul className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-3">
      {facts.map(({ icon: Icon, ...f }) => (
        <li key={f.label} className="flex min-w-0 flex-col items-center justify-center gap-2 rounded-xl border border-border px-2 py-4 text-center">
          <Icon className={cn("size-[1.375rem]", FACT_COLOR[f.color])} aria-hidden />
          <span className="text-body-sm leading-snug text-muted-foreground">{f.label}</span>
          <strong className="text-title-sm font-bold tabular-nums text-foreground">{f.value}</strong>
        </li>
      ))}
    </ul>
  );
}
