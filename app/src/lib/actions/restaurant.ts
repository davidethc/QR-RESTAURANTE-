"use server";

import { revalidatePath } from "next/cache";
import { refreshPublicMenuTag } from "@/lib/public-menu-tag";
import { createClient } from "@/lib/supabase/server";
import { publicStorageUrl } from "@/lib/supabase/config";
import { dbFailure } from "@/lib/db-errors";
import { billingSettingsSchema, restaurantSettingsSchema } from "@/lib/validations/restaurant";
import type { ActionResult } from "@/types/actions";

export async function updateRestaurantSettings(
  restaurantId: string,
  input: unknown
): Promise<ActionResult> {
  const parsed = restaurantSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("restaurants")
    .update({
      name: parsed.data.name,
      description: parsed.data.description || null,
      phone: parsed.data.phone || null,
      address: parsed.data.address || null,
    })
    .eq("id", restaurantId)
    .select("id");

  if (error) return dbFailure(error, "updateRestaurantSettings");
  // RLS bloquea en silencio (0 filas): sin esto se reportaría éxito.
  if (!data?.length) {
    return { ok: false, error: "No tienes permiso para cambiar estos datos." };
  }
  revalidatePath("/settings");
  await refreshPublicMenuTag();
  return { ok: true, data: undefined };
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

/**
 * No hay bucket propio para logos — se reutiliza `product-images`. La
 * política de Storage solo exige que el primer segmento de la ruta sea
 * el `restaurant_id` del que sube; no le importa si es un logo o un
 * plato, así que esto es seguro sin crear un bucket nuevo.
 */
export async function uploadRestaurantLogo(
  restaurantId: string,
  formData: FormData
): Promise<ActionResult<string>> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "Selecciona una imagen." };
  }
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return { ok: false, error: "Formato no permitido. Usa JPEG, PNG o WebP." };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return { ok: false, error: "La imagen no puede pesar más de 5 MB." };
  }

  const supabase = await createClient();
  const ext = file.name.split(".").pop() || "jpg";
  const path = `${restaurantId}/logo-${Date.now()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from("product-images")
    .upload(path, file, { contentType: file.type, upsert: false });

  if (uploadError) return dbFailure(uploadError, "uploadRestaurantLogo");

  const publicUrl = publicStorageUrl("product-images", path);

  const { data: updated, error: updateError } = await supabase
    .from("restaurants")
    .update({ logo_url: publicUrl })
    .eq("id", restaurantId)
    .select("id");

  if (updateError || !updated?.length) {
    await supabase.storage.from("product-images").remove([path]);
    if (updateError) return dbFailure(updateError, "uploadRestaurantLogo");
    return { ok: false, error: "No tienes permiso para cambiar el logo de este restaurante." };
  }

  revalidatePath("/settings");
  await refreshPublicMenuTag();
  return { ok: true, data: publicUrl };
}

/**
 * Cobro y caja: solo el dueño. El trigger guard_restaurant_owner_settings lo
 * hace cumplir en la base aunque alguien llame esto sin serlo.
 */
export async function updateBillingSettings(
  restaurantId: string,
  input: unknown
): Promise<ActionResult> {
  const parsed = billingSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("restaurants")
    .update({
      billing_enabled: parsed.data.billingEnabled,
      max_waiter_discount_pct: parsed.data.maxWaiterDiscountPct,
      business_day_cutoff: parsed.data.businessDayCutoff,
    })
    .eq("id", restaurantId);

  if (error) {
    if (error.code === "42501") return { ok: false, error: "Solo el dueño puede cambiar el cobro." };
    return dbFailure(error, "updateBillingSettings", "No se pudo guardar. Intenta de nuevo.");
  }
  revalidatePath("/settings");
  revalidatePath("/cash");
  revalidatePath("/orders");
  revalidatePath("/tables");
  return { ok: true, data: undefined };
}
