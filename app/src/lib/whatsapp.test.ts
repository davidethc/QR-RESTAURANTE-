import { describe, expect, it } from "vitest";
import { buildWhatsappUrl, composeOrderMessage, toWhatsappNumber } from "./whatsapp";
import type { CartItem, PublicProduct } from "@/types/menu";

const item = (name: string, quantity: number, subtotal: number, notes = ""): CartItem => ({
  product: { id: name, name } as PublicProduct,
  quantity,
  notes,
  subtotal,
});

describe("pedido por WhatsApp", () => {
  it("desde afuera no menciona mesa", () => {
    const msg = composeOrderMessage("Raíces", [item("Consomé", 2, 4)], 4);
    expect(msg.split("\n")[0]).toBe("Hola Raíces, quisiera hacer este pedido:");
    expect(msg).toContain("Total: ");
  });

  it("desde la mesa dice en cuál está y lleva las notas", () => {
    const msg = composeOrderMessage("Raíces", [item("Seco de chivo", 1, 9, "poca sal")], 9, 3);
    expect(msg.split("\n")[0]).toBe("Hola Raíces, estoy en la Mesa 3 y quisiera hacer este pedido:");
    expect(msg).toContain("Seco de chivo (poca sal)");
  });

  it("el número ecuatoriano viaja con código de país", () => {
    expect(toWhatsappNumber("0991646999")).toBe("593991646999");
    expect(buildWhatsappUrl(null, "hola")).toBeNull();
  });
});
