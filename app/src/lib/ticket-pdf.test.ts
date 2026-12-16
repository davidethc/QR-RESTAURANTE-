import { describe, expect, it } from "vitest";
import { SAMPLE_TICKET_BILL } from "@/components/print/sample-data";
import { ticketPdfLines, type PdfLine } from "./ticket-pdf";

const settings = {
  customer_ticket_header: "RUC 1790016919001",
  customer_ticket_footer: null,
  restaurant: { name: "Raíces", address: "Av. Siempre Viva", phone: "0999999999", timezone: "America/Guayaquil", logo_url: null },
} as unknown as Parameters<typeof ticketPdfLines>[0];

const texts = (lines: PdfLine[]) => lines.flatMap((l) => (l.kind === "text" ? [l.text] : l.kind === "row" ? [`${l.label}=${l.value}`] : []));

describe("nota de venta en PDF", () => {
  it("sale a consumidor final si la cuenta no tiene cliente", () => {
    const t = texts(ticketPdfLines(settings, SAMPLE_TICKET_BILL));
    expect(t[0]).toBe("RAÍCES");
    expect(t).toContain("Cliente: Consumidor final");
    expect(t).toContain("Cuenta #128");
    expect(t.some((x) => x.startsWith("TOTAL="))).toBe(true);
    expect(t).toContain("¡Gracias por su visita!");
  });

  it("lleva el nombre y la cédula del cliente", () => {
    const t = texts(ticketPdfLines(settings, { ...SAMPLE_TICKET_BILL, customer: { name: "Juan Pérez", tax_id: "1710034065" } }));
    expect(t).toContain("Cliente: Juan Pérez");
    expect(t).toContain("C.I./RUC: 1710034065");
  });
});
