import { describe, expect, it } from "vitest";
import { isPrintRequest, REMOTE_PRINT_MESSAGES } from "./remote-print";

const id = "247cebc9-0403-4c36-9d1e-2c1b86eeecd7";

describe("pedido de impresión desde el celular", () => {
  it("acepta solo dos identificadores válidos", () => {
    expect(isPrintRequest({ id, ticketId: id })).toBe(true);
    expect(isPrintRequest({ id })).toBe(false);
    expect(isPrintRequest({ id, ticketId: "1 or 1=1" })).toBe(false);
    expect(isPrintRequest({ id: 5, ticketId: id })).toBe(false);
    expect(isPrintRequest(null)).toBe(false);
    expect(isPrintRequest("print")).toBe(false);
  });

  it("solo dice que imprime cuando la computadora contestó", () => {
    expect(REMOTE_PRINT_MESSAGES.printing.title).toMatch(/^Imprimiendo/);
    expect(REMOTE_PRINT_MESSAGES["no-answer"].title).toMatch(/no respondió/);
  });
});
