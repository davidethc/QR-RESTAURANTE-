import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Bloque con título: borde, fondo blanco y cabecera propia, para que cada sección se lea aparte. */
export function TodaySection({
  id,
  title,
  icon: Icon,
  aside,
  children,
  className,
}: {
  id: string;
  title: string;
  icon: LucideIcon;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section aria-labelledby={id} className={cn("flex flex-col overflow-hidden rounded-card border border-border bg-card", className)}>
      <header className="flex items-center gap-2.5 border-b border-border px-4 py-3">
        <Icon className="size-4 text-muted-foreground" aria-hidden />
        <h2 id={id} className="flex-1 text-body font-semibold text-foreground">
          {title}
        </h2>
        {aside}
      </header>
      {children}
    </section>
  );
}
