"use client";

import { useId, useState } from "react";
import { cn, formatPrice } from "@/lib/utils";
import { arcPath, donutSlices } from "./scale";

const RADIUS = 72;
const COLORS = ["var(--chart-sales)", "var(--chart-blue)", "var(--chart-teal)", "var(--chart-orange)", "var(--chart-green)"];

/** Dona con el total en el centro; al pasar por un color muestra cuál es y cuánto. */
export function DonutChart({
  items,
  title,
  center,
  className,
}: {
  items: { label: string; value: number }[];
  title: string;
  /** Texto sobre la suma, en el hueco. */
  center: string;
  className?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const captionId = useId();
  const slices = donutSlices(items);
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  const starts = slices.map((_, i) => slices.slice(0, i).reduce((sum, s) => sum + s.percent / 100, 0));
  const current = active === null ? null : slices[active];

  return (
    <figure className={cn("flex min-w-0 flex-col items-center gap-5", className)} aria-labelledby={captionId}>
      <figcaption id={captionId} className="sr-only">
        {title}
      </figcaption>
      <div className="relative w-full max-w-60" onPointerLeave={() => setActive(null)}>
        <svg viewBox="0 0 200 200" className="block w-full" aria-hidden>
          {slices.map((s, i) => (
            <path
              key={s.label}
              d={arcPath(starts[i], starts[i] + s.percent / 100, 100, RADIUS)}
              fill="none"
              stroke={COLORS[i]}
              strokeWidth={active === i ? 32 : 27}
              className="chart-fade cursor-pointer transition-[stroke-width,opacity] duration-150 motion-reduce:transition-none"
              opacity={active === null || active === i ? 1 : 0.55}
              onPointerEnter={() => setActive(i)}
              onPointerDown={() => setActive(i)}
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-[22%] flex flex-col items-center justify-center text-center">
          <span className="line-clamp-2 text-caption text-muted-foreground">{current ? current.label : center}</span>
          <strong className="text-title-sm font-bold tabular-nums text-foreground">{formatPrice(current ? current.value : total)}</strong>
          {current && <span className="text-caption tabular-nums text-muted-foreground">{Math.round(current.percent)}%</span>}
        </div>
      </div>
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-body-sm text-muted-foreground">
        {slices.map((s, i) => (
          <li key={s.label} className="inline-flex min-w-0 items-center gap-2" onPointerEnter={() => setActive(i)} onPointerLeave={() => setActive(null)}>
            <span className="size-3 shrink-0 rounded-full" style={{ background: COLORS[i] }} aria-hidden />
            <span className="truncate">
              {s.label} <span className="tabular-nums">({s.percent.toFixed(1).replace(".", ",")}%)</span>
            </span>
            <span className="sr-only">{formatPrice(s.value)}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
