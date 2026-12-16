import { z } from "zod";
import { checkIdentification } from "@/lib/ecuador-id";

const uuid = (message: string) => z.uuid({ message });

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, { message })
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

export const customerFormSchema = z
  .object({
    customerId: uuid("Cliente inválido").nullable(),
    idType: z.enum(["CEDULA", "RUC", "PASAPORTE"]),
    identification: z.string().trim().min(1, { message: "Escribe la cédula, el RUC o el pasaporte." }),
    name: z
      .string()
      .trim()
      .min(2, { message: "Escribe el nombre del cliente." })
      .max(120, { message: "El nombre admite hasta 120 letras." }),
    email: z
      .string()
      .trim()
      .max(200)
      .refine((v) => v === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), { message: "Revisa el correo." })
      .optional(),
    phone: z
      .string()
      .trim()
      .refine((v) => v === "" || /^[0-9+() -]{6,30}$/.test(v), { message: "Revisa el teléfono." })
      .optional(),
    address: optionalText(200, "La dirección admite hasta 200 letras."),
  })
  .superRefine((v, ctx) => {
    const check = checkIdentification(v.identification, v.idType);
    if (!check.ok) ctx.addIssue({ code: "custom", path: ["identification"], message: check.error });
  });

export type CustomerFormInput = z.input<typeof customerFormSchema>;

export const saveCustomerSchema = customerFormSchema.and(z.object({ restaurantId: uuid("Restaurante inválido") }));
export type SaveCustomerInput = z.input<typeof saveCustomerSchema>;

export const searchCustomersSchema = z.object({
  restaurantId: uuid("Restaurante inválido"),
  search: z.string().trim().max(60).optional(),
  limit: z.number().int().min(1).max(1000).optional(),
});

export const setBillCustomerSchema = z.object({
  billId: uuid("Cuenta inválida"),
  customerId: uuid("Cliente inválido").nullable(),
});

export const customerIdSchema = z.object({ customerId: uuid("Cliente inválido") });

export const tableCustomerNameSchema = z.object({
  tableId: uuid("Mesa inválida"),
  name: z.string().trim().max(40, { message: "El nombre admite hasta 40 letras." }),
});
