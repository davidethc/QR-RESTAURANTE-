import { formatPrice } from "@/lib/utils";
import { formatTicketDateTime, textLines, ticketTitle } from "@/lib/printing";
import type { PrintingSettings, TicketBill } from "@/types/printing";

/**
 * La nota de venta como PDF de 80 mm de ancho (mismo contenido que el
 * ticket impreso), para guardarla o mandarla por WhatsApp o correo.
 * Las líneas se arman aquí, sin jsPDF, para poder probarlas.
 */

export type PdfLine =
  | { kind: "text"; text: string; align?: "left" | "center"; bold?: boolean; size?: number }
  | { kind: "row"; label: string; value: string; bold?: boolean }
  | { kind: "rule" };

type Header = Pick<PrintingSettings, "customer_ticket_header" | "customer_ticket_footer" | "restaurant">;

export function ticketPdfLines(settings: Header, bill: TicketBill): PdfLine[] {
  const { restaurant } = settings;
  const out: PdfLine[] = [];
  out.push({ kind: "text", text: restaurant.name.toUpperCase(), align: "center", bold: true, size: 11 });
  for (const l of textLines(settings.customer_ticket_header)) out.push({ kind: "text", text: l, align: "center" });
  if (restaurant.address) out.push({ kind: "text", text: restaurant.address, align: "center" });
  if (restaurant.phone) out.push({ kind: "text", text: `Tel. ${restaurant.phone}`, align: "center" });
  out.push({ kind: "rule" });

  out.push({ kind: "text", text: ticketTitle(bill.status), align: "center", bold: true });
  out.push({ kind: "text", text: `Cuenta #${bill.bill_number}` });
  out.push({ kind: "text", text: bill.place_label });
  out.push({ kind: "text", text: formatTicketDateTime(bill.timestamp, restaurant.timezone) });
  out.push({ kind: "rule" });
  out.push({ kind: "text", text: `Cliente: ${bill.customer?.name ?? "Consumidor final"}` });
  if (bill.customer?.tax_id) out.push({ kind: "text", text: `C.I./RUC: ${bill.customer.tax_id}` });
  out.push({ kind: "rule" });

  for (const line of bill.lines) {
    const name = `${line.quantity}x ${line.product_name}${line.variant_name ? ` (${line.variant_name})` : ""}`;
    out.push({ kind: "row", label: name, value: formatPrice(line.subtotal) });
    for (const o of line.options ?? []) {
      out.push({ kind: "text", text: `   + ${o.qty > 1 ? `${o.qty}x ` : ""}${o.value_name}`, size: 8 });
    }
    if (line.notes) out.push({ kind: "text", text: `   * ${line.notes}`, size: 8 });
  }
  out.push({ kind: "rule" });

  out.push({ kind: "row", label: "Subtotal", value: formatPrice(bill.subtotal) });
  for (const d of bill.discounts) out.push({ kind: "row", label: `Desc. ${d.reason}`, value: `-${formatPrice(d.amount)}` });
  out.push({ kind: "row", label: "TOTAL", value: formatPrice(bill.total), bold: true });
  if (bill.tax) {
    out.push({ kind: "text", text: "IVA incluido", size: 8 });
    out.push({ kind: "row", label: "Base imponible", value: formatPrice(bill.tax.base) });
    out.push({ kind: "row", label: `IVA ${bill.tax.ratePct}%`, value: formatPrice(bill.tax.tax) });
  }

  if (bill.payments.length > 0) {
    out.push({ kind: "rule" });
    out.push({ kind: "text", text: "PAGOS", bold: true });
    for (const p of bill.payments) {
      out.push({ kind: "row", label: p.label, value: formatPrice(p.amount) });
      if (p.tip_amount > 0) out.push({ kind: "row", label: "  Propina", value: formatPrice(p.tip_amount) });
      if (p.tendered_amount != null) {
        out.push({ kind: "row", label: "  Recibido", value: formatPrice(p.tendered_amount) });
        out.push({ kind: "row", label: "  Vuelto", value: formatPrice(p.change_amount ?? 0) });
      }
    }
  }

  out.push({ kind: "rule" });
  const footer = textLines(settings.customer_ticket_footer);
  for (const l of footer.length > 0 ? footer : ["¡Gracias por su visita!"]) out.push({ kind: "text", text: l, align: "center" });
  out.push({ kind: "text", text: "Comprobante interno — no válido como factura", align: "center", size: 7 });
  return out;
}

const WIDTH_MM = 80;
const MARGIN_MM = 5;
const BASE_PT = 9;
const PT_TO_MM = 0.3528;

/** Descarga `nota-de-venta-<n>.pdf`. jsPDF se carga solo al tocar el botón. */
export async function downloadTicketPdf(settings: Header, bill: TicketBill): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const lines = ticketPdfLines(settings, bill);
  const usable = WIDTH_MM - MARGIN_MM * 2;

  // Primera pasada en un documento de medida: cuánto alto ocupa todo.
  const measure = new jsPDF({ unit: "mm", format: [WIDTH_MM, 500] });
  measure.setFont("courier", "normal");
  const layout = lines.map((l) => {
    const size = l.kind === "text" ? (l.size ?? BASE_PT) : BASE_PT;
    measure.setFontSize(size);
    const lineH = size * PT_TO_MM * 1.35;
    if (l.kind === "rule") return { l, rows: [] as string[], size, height: 3 };
    if (l.kind === "row") {
      const valueW = measure.getTextWidth(l.value) + 2;
      const rows = measure.splitTextToSize(l.label, usable - valueW) as string[];
      return { l, rows, size, height: rows.length * lineH };
    }
    const rows = measure.splitTextToSize(l.text, usable) as string[];
    return { l, rows, size, height: rows.length * lineH };
  });
  const height = MARGIN_MM * 2 + layout.reduce((s, x) => s + x.height, 0);

  const doc = new jsPDF({ unit: "mm", format: [WIDTH_MM, Math.max(height, 60)], compress: true });
  let y = MARGIN_MM;
  for (const { l, rows, size, height: h } of layout) {
    const lineH = size * PT_TO_MM * 1.35;
    if (l.kind === "rule") {
      doc.setLineDashPattern([0.8, 0.8], 0);
      doc.setLineWidth(0.2);
      doc.line(MARGIN_MM, y + 1.4, WIDTH_MM - MARGIN_MM, y + 1.4);
      y += h;
      continue;
    }
    doc.setFont("courier", l.bold ? "bold" : "normal");
    doc.setFontSize(size);
    rows.forEach((row, i) => {
      const baseline = y + lineH * (i + 0.8);
      if (l.kind === "text" && l.align === "center") {
        doc.text(row, WIDTH_MM / 2, baseline, { align: "center" });
      } else {
        doc.text(row, MARGIN_MM, baseline);
      }
      if (l.kind === "row" && i === 0) doc.text(l.value, WIDTH_MM - MARGIN_MM, baseline, { align: "right" });
    });
    y += h;
  }

  doc.save(`nota-de-venta-${bill.bill_number}.pdf`);
}
