import type { IdType } from "@/lib/ecuador-id";
import type { PaymentMethod } from "@/config/constants";

export type Customer = {
  id: string;
  id_type: IdType;
  identification: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  created_at: string;
};

/** Fila de la lista de Clientes: la ficha y lo que consumió. */
export type CustomerSummary = Customer & {
  visits: number;
  total_spent: number;
  last_visit: string | null;
};

export type CustomerBill = {
  id: string;
  bill_number: number;
  total: number;
  at: string;
  place_label: string;
};

export type CustomerDetail = Customer & { bills: CustomerBill[] };

/** Cliente copiado en la cuenta (lo que sale en la nota de venta). */
export type BillCustomer = {
  id: string | null;
  name: string;
  tax_id: string | null;
  email: string | null;
};

/** Una nota de venta en la lista de Ventas. */
export type SalesNote = {
  id: string;
  bill_number: number;
  status: "PAID" | "CLOSED";
  at: string;
  place_label: string;
  customer_name: string | null;
  customer_tax_id: string | null;
  total: number;
  discount_total: number;
  tip_total: number;
  methods: PaymentMethod[];
};
