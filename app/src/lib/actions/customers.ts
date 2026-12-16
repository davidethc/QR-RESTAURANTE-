"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { callUntypedRpc } from "@/lib/supabase/untyped-rpc";
import { dbFailure } from "@/lib/db-errors";
import { cleanIdentification } from "@/lib/ecuador-id";
import {
  customerIdSchema,
  saveCustomerSchema,
  searchCustomersSchema,
  setBillCustomerSchema,
  type SaveCustomerInput,
} from "@/lib/validations/customers";
import type { ActionResult } from "@/types/actions";
import type { Bill } from "@/types/billing";
import type { Customer, CustomerDetail, CustomerSummary } from "@/types/customers";

/**
 * Clientes. Las reglas (quién puede, que el número no se repita) viven en
 * las RPCs; aquí se valida la forma (incluido el dígito verificador de la
 * cédula y el RUC) y se traduce el resultado. Ninguna action lanza.
 */

function firstIssue(error: { issues: { message: string; path: PropertyKey[] }[] }) {
  const issue = error.issues[0];
  return { message: issue?.message ?? "Datos inválidos.", field: issue?.path[0]?.toString() };
}

async function run<T>(fn: string, args: Record<string, unknown>): Promise<ActionResult<T>> {
  try {
    const supabase = await createClient();
    const { data, error } = await callUntypedRpc<T>(supabase, fn, args);
    if (error) return dbFailure(error, `rpc ${fn}`);
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, error: "No se pudo completar la operación. Intenta de nuevo." };
  }
}

export async function saveCustomer(input: SaveCustomerInput): Promise<ActionResult<Customer>> {
  const parsed = saveCustomerSchema.safeParse(input);
  if (!parsed.success) {
    const { message, field } = firstIssue(parsed.error);
    return { ok: false, error: message, field };
  }
  const v = parsed.data;
  const result = await run<Customer>("save_customer", {
    p_restaurant_id: v.restaurantId,
    p_customer_id: v.customerId,
    p_id_type: v.idType,
    p_identification: cleanIdentification(v.identification),
    p_name: v.name,
    p_email: v.email || null,
    p_phone: v.phone || null,
    p_address: v.address ?? null,
  });
  if (result.ok) revalidatePath("/customers");
  return result;
}

export async function searchCustomers(
  restaurantId: string,
  search?: string,
  limit = 8
): Promise<ActionResult<CustomerSummary[]>> {
  const parsed = searchCustomersSchema.safeParse({ restaurantId, search, limit });
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error).message };
  return run<CustomerSummary[]>("list_customers", {
    p_restaurant_id: parsed.data.restaurantId,
    p_search: parsed.data.search || null,
    p_limit: parsed.data.limit ?? 8,
  });
}

export async function getCustomerDetail(customerId: string): Promise<ActionResult<CustomerDetail>> {
  const parsed = customerIdSchema.safeParse({ customerId });
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error).message };
  return run<CustomerDetail>("get_customer", { p_customer_id: parsed.data.customerId });
}

/** Pone el cliente en la cuenta; `null` vuelve a consumidor final. */
export async function setBillCustomer(billId: string, customerId: string | null): Promise<ActionResult<Bill>> {
  const parsed = setBillCustomerSchema.safeParse({ billId, customerId });
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error).message };
  const result = await run<Bill>("set_bill_customer", {
    p_bill_id: parsed.data.billId,
    p_customer_id: parsed.data.customerId,
  });
  if (result.ok) {
    revalidatePath("/cash");
    revalidatePath("/customers");
  }
  return result;
}
