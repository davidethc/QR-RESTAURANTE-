import { describe, expect, it } from "vitest";
import { arcPath, donutSlices, niceScale, shortDay, shortMoney, smoothPath, straightPath } from "./scale";

describe("niceScale", () => {
  it("marcas redondas desde cero", () => {
    expect(niceScale([94.95, 310, 341])).toEqual({ max: 400, ticks: [0, 100, 200, 300, 400] });
  });
  it("sin ventas sigue teniendo un eje", () => {
    expect(niceScale([0, 0])).toEqual({ max: 1, ticks: [0, 1] });
    expect(niceScale([])).toEqual({ max: 1, ticks: [0, 1] });
  });
});

describe("trazos", () => {
  const points = [
    { x: 0, y: 100 },
    { x: 10, y: 100 },
    { x: 20, y: 0 },
  ];
  it("recto pasa por cada punto", () => {
    expect(straightPath(points)).toBe("M 0 100 L 10 100 L 20 0");
  });
  it("la curva queda plana entre dos días iguales y no se pasa", () => {
    const d = smoothPath(points);
    expect(d.startsWith("M 0 100 C 3.33 100 6.67 100 10 100")).toBe(true);
    const ys = d.match(/-?\d+(\.\d+)?/g)!.map(Number).filter((_, i) => i % 2 === 1);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(100);
  });
  it("aguanta cero y un punto", () => {
    expect(smoothPath([])).toBe("");
    expect(smoothPath([{ x: 5, y: 5 }])).toBe("M 5 5");
  });
});

describe("donutSlices", () => {
  it("ordena, agrupa el resto en Otros y suma 100", () => {
    const slices = donutSlices([1, 2, 3, 4, 5, 6, 0].map((value) => ({ label: `c${value}`, value })));
    expect(slices.map((s) => s.label)).toEqual(["c6", "c5", "c4", "c3", "Otros"]);
    expect(slices.at(-1)?.value).toBe(3);
    expect(slices.reduce((sum, s) => sum + s.percent, 0)).toBeCloseTo(100);
  });
});

describe("arcPath", () => {
  it("va de arriba hacia la derecha y cierra la vuelta entera", () => {
    expect(arcPath(0, 0.5, 100, 72)).toBe("M 100 28 A 72 72 0 0 1 172 100 A 72 72 0 0 1 100 172");
    expect(arcPath(0, 1, 100, 72)).toBe("M 100 28 A 72 72 0 0 1 100 172 A 72 72 0 0 1 100 28");
  });
});

describe("rótulos", () => {
  it("día y dinero cortos", () => {
    expect(shortDay("2026-12-19")).toBe("19 dic");
    expect(shortMoney(310.4).replace(/\s/g, "")).toBe("$310");
    expect(shortMoney(94.95).replace(/\s/g, "")).toBe("$94,95");
  });
});
