/** Geometría de los gráficos: escala con marcas redondas, curva suave y segmentos de la dona. */

export type Scale = { max: number; ticks: number[] };

function niceStep(rough: number): number {
  if (rough <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(rough));
  const base = rough / power;
  return (base <= 1 ? 1 : base <= 2 ? 2 : base <= 5 ? 5 : 10) * power;
}

/** Escala desde cero con unas cuatro marcas redondas ($0, $100, $200…). */
export function niceScale(values: readonly number[]): Scale {
  const top = Math.max(0, ...values.filter(Number.isFinite));
  const step = niceStep(top / 4);
  const max = Math.max(step, Math.ceil(top / step) * step);
  const ticks: number[] = [];
  for (let n = 0; n <= max + step / 2; n += step) ticks.push(Number(n.toPrecision(12)));
  return { max, ticks };
}

export type Point = { x: number; y: number };

const r = (v: number) => Number(v.toFixed(2));

/** Tramos rectos entre los puntos. */
export function straightPath(points: readonly Point[]): string {
  return points.map((p, i) => `${i === 0 ? "M" : "L"} ${r(p.x)} ${r(p.y)}`).join(" ");
}

/**
 * Curva suave que pasa por todos los puntos sin pasarse de ellos (spline
 * monótona de Fritsch-Carlson): entre dos días iguales queda plana y nunca
 * baja de cero si los datos no bajan. Los puntos vienen ordenados por `x`.
 */
export function smoothPath(points: readonly Point[]): string {
  const n = points.length;
  if (n === 0) return "";
  if (n === 1) return `M ${r(points[0].x)} ${r(points[0].y)}`;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(points[i + 1].x - points[i].x);
    slope.push(dx[i] ? (points[i + 1].y - points[i].y) / dx[i] : 0);
  }
  const tangent: number[] = [slope[0]];
  for (let i = 1; i < n - 1; i++) {
    tangent.push(slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2);
  }
  tangent.push(slope[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    const m = slope[i];
    if (m === 0) {
      tangent[i] = 0;
      tangent[i + 1] = 0;
      continue;
    }
    const a = tangent[i] / m;
    const b = tangent[i + 1] / m;
    const s = a * a + b * b;
    if (s > 9) {
      const k = 3 / Math.sqrt(s);
      tangent[i] = k * a * m;
      tangent[i + 1] = k * b * m;
    }
  }
  let d = `M ${r(points[0].x)} ${r(points[0].y)}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const third = dx[i] / 3;
    d += ` C ${r(p0.x + third)} ${r(p0.y + tangent[i] * third)} ${r(p1.x - third)} ${r(p1.y - tangent[i + 1] * third)} ${r(p1.x)} ${r(p1.y)}`;
  }
  return d;
}

export type Slice = { label: string; value: number; percent: number };

/** Segmentos de mayor a menor; con más de cinco, los cuatro primeros y "Otros". */
export function donutSlices(items: readonly { label: string; value: number }[]): Slice[] {
  const sorted = items.filter((s) => s.value > 0).sort((a, b) => b.value - a.value);
  const shown =
    sorted.length <= 5
      ? sorted
      : [...sorted.slice(0, 4), { label: "Otros", value: sorted.slice(4).reduce((sum, s) => sum + s.value, 0) }];
  const total = shown.reduce((sum, s) => sum + s.value, 0);
  return shown.map((s) => ({ label: s.label, value: s.value, percent: total ? (s.value / total) * 100 : 0 }));
}

/** Arco de un segmento de la dona; `from` y `to` son fracciones de la vuelta, desde arriba y hacia la derecha. */
export function arcPath(from: number, to: number, center: number, radius: number): string {
  const at = (turn: number) => {
    const angle = (turn - 0.25) * 2 * Math.PI;
    return `${r(center + radius * Math.cos(angle))} ${r(center + radius * Math.sin(angle))}`;
  };
  // Una vuelta entera no cabe en un solo arco: se parte en dos mitades.
  const middle = (from + to) / 2;
  return `M ${at(from)} A ${radius} ${radius} 0 0 1 ${at(middle)} A ${radius} ${radius} 0 0 1 ${at(to)}`;
}

const DAY_MONTH = new Intl.DateTimeFormat("es-EC", { day: "numeric", month: "short", timeZone: "UTC" });

/** "2026-12-19" → "19 dic", sin pasar por la zona del navegador. */
export function shortDay(date: string): string {
  return DAY_MONTH.format(new Date(`${date}T00:00:00Z`)).replace(".", "");
}

const WHOLE = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const CENTS = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" });

/** Rótulo corto: sin centavos desde 100 ("$310"); debajo, con centavos ("$94,95"). */
export function shortMoney(value: number): string {
  return value >= 100 || Number.isInteger(value) ? WHOLE.format(value) : CENTS.format(value);
}
