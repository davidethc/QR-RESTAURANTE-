import { describe, expect, it } from "vitest";
import { comandaMoney, ticketNoteLabel, countPendingTickets, formatTimer, pendingLabel, serviceLabel, timerTone } from "./kds";

const t = { warn_minutes: 10, alert_minutes: 20 };

describe("timerTone", () => {
  it.each([
    [0, "green"],
    [9.9, "green"],
    [10, "yellow"],
    [19.9, "yellow"],
    [20, "red"],
    [150, "red"],
  ])("%s min -> %s", (m, tone) => expect(timerTone(m, t)).toBe(tone));
  it("respeta umbrales personalizados", () => {
    expect(timerTone(4, { warn_minutes: 3, alert_minutes: 5 })).toBe("yellow");
  });
});

describe("formatTimer", () => {
  it("formatea mm:ss", () => expect(formatTimer(332)).toBe("05:32"));
  it("negativos a cero", () => expect(formatTimer(-5)).toBe("00:00"));
  it("tope +99 min", () => {
    expect(formatTimer(99 * 60 + 59)).toBe("99:59");
    expect(formatTimer(100 * 60)).toBe("+99 min");
  });
});

describe("conteo por comandas", () => {
  it("un pedido con 2 comandas cuenta 2", () => {
    const n = countPendingTickets([
      { kitchen_status: "pending" },
      { kitchen_status: "pending" },
      { kitchen_status: "completed" },
    ]);
    expect(n).toBe(2);
    expect(pendingLabel(n)).toBe("2 comandas por preparar");
    expect(pendingLabel(1)).toBe("1 comanda por preparar");
  });
});

describe("rótulo de la nota", () => {
  it("separa el aviso de cambio de una nota escrita por el mesero", () => {
    expect(ticketNoteLabel("YA NO PREPARAR: 1 x Medio cuy")).toBe("Cambio en el pedido");
    expect(ticketNoteLabel("todo sin lechuga")).toBe("Nota de toda la comanda");
  });
});

describe("precios de la comanda", () => {
  it("da el precio de cada plato y el total, sin los cancelados", () => {
    const items = [
      { id: "a", subtotal: 0.1, cancelled: false },
      { id: "b", subtotal: 0.2, cancelled: false },
      { id: "c", subtotal: 5, cancelled: true },
    ];
    expect(comandaMoney(items)).toEqual({ lines: { a: 0.1, b: 0.2 }, shipping: 0, total: 0.3 });
    expect(comandaMoney(items, 1.5)).toMatchObject({ shipping: 1.5, total: 1.8 });
    expect(comandaMoney([]).total).toBe(0);
  });
});

describe("lugar de la comanda", () => {
  const counter = (service_type: string | null, place_label = "Para llevar #3 · Marta") =>
    serviceLabel({ service_type, table_number: null, place_label });

  it("distingue lo de mostrador aunque la base lo rotule para llevar", () => {
    expect(counter("dine_in_no_table")).toBe("Para comer aquí #3");
    expect(counter("takeaway")).toBe("Para llevar #3");
    expect(counter("delivery")).toBe("Domicilio #3");
    expect(counter("delivery", "Para llevar #?")).toBe("Domicilio");
  });
  it("la mesa y los pedidos sin tipo quedan igual", () => {
    expect(serviceLabel({ service_type: "table", table_number: 8, place_label: "Mesa 8" })).toBe("Mesa 8");
    expect(counter(null)).toBe("Para llevar #3 · Marta");
  });
});
