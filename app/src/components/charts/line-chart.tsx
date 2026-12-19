"use client";

import { useEffect, useId, useRef, useState } from "react";
import { cn, formatPrice } from "@/lib/utils";
import { niceScale, shortDay, shortMoney, smoothPath, straightPath } from "./scale";

export type LinePoint = {
  /** Día YYYY-MM-DD. */
  date: string;
  value: number;
  /** Segunda serie del mismo día (compras frente a ventas). */
  second?: number;
  /** Dato que solo se lee en el detalle (nº de ventas). */
  extra?: number;
};

const HEIGHT = 280;
const TOP = 26;
const BOTTOM = 34;
const RIGHT = 18;
/** Aire entre el eje y el primer y último punto. */
const PAD = 10;
const LABEL_H = 18;

/**
 * Ventas por día en línea con puntos y un área suave debajo. El dibujo mide
 * lo mismo que la pantalla, así los textos salen siempre a 12 px.
 * `smooth` curva la línea; `labels` pone el monto sobre cada punto.
 */
export function LineChart({
  points,
  title,
  label,
  secondLabel,
  extraLabel,
  smooth = false,
  labels = false,
  color = "var(--chart-sales)",
  secondColor = "var(--chart-purchases)",
}: {
  points: LinePoint[];
  title: string;
  label: string;
  secondLabel?: string;
  extraLabel?: string;
  smooth?: boolean;
  labels?: boolean;
  color?: string;
  secondColor?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [active, setActive] = useState<number | null>(null);
  const captionId = useId();

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const scale = niceScale(points.flatMap((p) => (secondLabel ? [p.value, p.second ?? 0] : [p.value])));
  const left = 14 + Math.max(...scale.ticks.map((t) => shortMoney(t).length)) * 7;
  const usable = width - left - RIGHT - PAD * 2;
  const step = points.length > 1 ? usable / (points.length - 1) : usable;
  const plot = HEIGHT - TOP - BOTTOM;
  const y = (v: number) => TOP + plot * (1 - v / scale.max);
  const x = (i: number) => left + PAD + (points.length === 1 ? step / 2 : i * step);

  const first = points.map((p, i) => ({ x: x(i), y: y(p.value) }));
  const second = points.map((p, i) => ({ x: x(i), y: y(p.second ?? 0) }));
  const draw = smooth ? smoothPath : straightPath;
  const line = draw(first);
  const area = first.length ? `${line} L ${first[first.length - 1].x} ${y(0)} L ${first[0].x} ${y(0)} Z` : "";
  const radius = step < 14 ? 3 : 4.5;
  const every = Math.max(1, Math.ceil(64 / Math.max(1, step)));
  const last = points.length - 1;
  const showDay = (i: number) => i === last || (i % every === 0 && (last - i) * step >= 48);

  const tags = labels
    ? points.flatMap((p, i) => {
        const s = secondLabel ? (p.second ?? 0) : 0;
        const both = p.value > 0 && s > 0;
        return [
          p.value > 0 && { key: `a${i}`, ...first[i], value: p.value, below: both && p.value < s },
          s > 0 && { key: `b${i}`, ...second[i], value: s, below: both && s <= p.value },
        ].filter((t): t is Exclude<typeof t, false> => Boolean(t));
      })
    : [];

  const current = active === null ? null : points[active];

  return (
    <figure className="flex min-w-0 flex-col" aria-labelledby={captionId}>
      <figcaption id={captionId} className="sr-only">
        {title}
      </figcaption>
      <div ref={box} className="relative w-full overflow-hidden" onPointerLeave={() => setActive(null)}>
        <svg viewBox={`0 0 ${width} ${HEIGHT}`} className="block h-[280px] w-full" preserveAspectRatio="xMinYMin meet" aria-hidden>
          {scale.ticks.map((tick) => (
            <g key={tick}>
              {tick > 0 && (
                <line x1={left} x2={width - RIGHT} y1={y(tick)} y2={y(tick)} stroke="var(--border-strong)" strokeDasharray="2 5" />
              )}
              <text x={left - 8} y={y(tick) + 4} textAnchor="end" className="fill-muted-foreground text-[12px] tabular-nums">
                {shortMoney(tick)}
              </text>
            </g>
          ))}
          <line x1={left} x2={width - RIGHT} y1={y(0)} y2={y(0)} stroke="var(--muted-foreground)" />

          <path d={area} fill={color} className="chart-fade" fillOpacity={0.1} />
          {secondLabel && (
            <path d={draw(second)} pathLength={1} className="chart-draw" fill="none" stroke={secondColor} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
          )}
          <path d={line} pathLength={1} className="chart-draw" fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />

          {points.map((p, i) => (
            <g key={p.date}>
              {showDay(i) && (
                <text x={x(i)} y={HEIGHT - 10} textAnchor="middle" className="fill-muted-foreground text-[12px]">
                  {shortDay(p.date)}
                </text>
              )}
              {active === i && <line x1={x(i)} x2={x(i)} y1={TOP} y2={y(0)} stroke={color} strokeOpacity={0.35} />}
              {secondLabel && (
                <circle cx={second[i].x} cy={second[i].y} r={active === i ? radius + 1.5 : radius} fill={secondColor} className="chart-fade" />
              )}
              <circle
                cx={first[i].x}
                cy={first[i].y}
                r={active === i ? radius + 1.5 : radius}
                fill={smooth || active === i ? color : "var(--card)"}
                stroke={color}
                strokeWidth={2}
                className="chart-fade"
              />
            </g>
          ))}

          {tags.map((tag) => {
            const text = shortMoney(tag.value);
            const w = text.length * 6.6 + 12;
            const cx = Math.min(width - RIGHT - w / 2, Math.max(left + w / 2, tag.x));
            const top = tag.below ? tag.y + 9 : Math.max(0, tag.y - LABEL_H - 7);
            return (
              <g key={tag.key} className="chart-fade pointer-events-none">
                <rect x={cx - w / 2} y={top} width={w} height={LABEL_H} rx={4} fill="var(--foreground)" />
                <text x={cx} y={top + 12.8} textAnchor="middle" className="fill-card text-[11px] font-semibold tabular-nums">
                  {text}
                </text>
              </g>
            );
          })}

          {points.map((p, i) => (
            <rect
              key={p.date}
              x={x(i) - step / 2}
              y={0}
              width={step}
              height={HEIGHT}
              fill="transparent"
              onPointerEnter={() => setActive(i)}
              onPointerDown={() => setActive(i)}
            />
          ))}
        </svg>

        {current && active !== null && (
          <div
            className="pointer-events-none absolute top-0 z-10 flex -translate-x-1/2 flex-col gap-0.5 whitespace-nowrap rounded-control bg-foreground px-3 py-2 text-caption text-card shadow-lg"
            style={{ left: Math.min(width - 84, Math.max(84, x(active))) }}
          >
            <strong className="font-semibold">{shortDay(current.date)}</strong>
            <span className="tabular-nums">
              {label}: {formatPrice(current.value)}
            </span>
            {secondLabel && (
              <span className="tabular-nums">
                {secondLabel}: {formatPrice(current.second ?? 0)}
              </span>
            )}
            {extraLabel && current.extra !== undefined && (
              <span className="tabular-nums">
                {extraLabel}: {current.extra}
              </span>
            )}
          </div>
        )}
      </div>

      {secondLabel && (
        <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2 pt-3 text-body-sm text-muted-foreground" aria-hidden>
          <Legend color={color}>{label}</Legend>
          <Legend color={secondColor}>{secondLabel}</Legend>
        </ul>
      )}

      <table className="sr-only">
        <thead>
          <tr>
            <th scope="col">Día</th>
            <th scope="col">{label}</th>
            {secondLabel && <th scope="col">{secondLabel}</th>}
            {extraLabel && <th scope="col">{extraLabel}</th>}
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.date}>
              <th scope="row">{shortDay(p.date)}</th>
              <td>{formatPrice(p.value)}</td>
              {secondLabel && <td>{formatPrice(p.second ?? 0)}</td>}
              {extraLabel && <td>{p.extra ?? 0}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function Legend({ color, children, className }: { color: string; children: React.ReactNode; className?: string }) {
  return (
    <li className={cn("inline-flex items-center gap-2", className)}>
      <span className="size-3 rounded-full" style={{ background: color }} />
      {children}
    </li>
  );
}
