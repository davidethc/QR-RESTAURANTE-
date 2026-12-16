"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { callUntypedRpc } from "@/lib/supabase/untyped-rpc";
import { refreshPublicMenuTag } from "@/lib/public-menu-tag";
import { dbFailure } from "@/lib/db-errors";
import type { ActionResult } from "@/types/actions";

export type QrOrderMode = "whatsapp" | "approval" | "direct";

/**
 * Qué puede hacer el cliente desde el QR (solo dueño o administrador; la
 * base lo exige):
 * - whatsapp: solo llama al mesero o manda su pedido por WhatsApp;
 * - approval: carga pedidos que el mesero aprueba;
 * - direct: carga pedidos que van directo a cocina.
 */
export async function setQrOrderMode(restaurantId: string, mode: QrOrderMode): Promise<ActionResult> {
  if (mode !== "whatsapp" && mode !== "approval" && mode !== "direct") {
    return { ok: false, error: "Valor inválido." };
  }
  const supabase = await createClient();

  const enabled = await callUntypedRpc<boolean>(supabase, "set_customer_orders_enabled", {
    p_restaurant_id: restaurantId,
    p_enabled: mode !== "whatsapp",
  });
  if (enabled.error) return dbFailure(enabled.error, "setQrOrderMode");

  if (mode !== "whatsapp") {
    const { error } = await supabase.rpc("set_qr_settings", {
      p_restaurant_id: restaurantId,
      p_require_approval: mode === "approval",
    });
    if (error) return dbFailure(error, "setQrOrderMode");
  }

  await refreshPublicMenuTag();
  revalidatePath("/settings");
  return { ok: true, data: undefined };
}
