"use client";

import { useEffect, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Loader2, MapPin, Plus, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/shared/segmented-control";
import { notify } from "@/lib/notifications";
import { saveCustomer } from "@/lib/actions/customers";
import { checkIdentification, detectIdType, ID_TYPE_LABEL, type IdType } from "@/lib/ecuador-id";
import { customerFormSchema, type CustomerFormInput } from "@/lib/validations/customers";
import type { Customer } from "@/types/customers";

export type CustomerDraft = Partial<Pick<Customer, "identification" | "name">>;

const ID_TYPES: IdType[] = ["CEDULA", "RUC", "PASAPORTE"];

function emptyValues(customer: Customer | null, draft: CustomerDraft | undefined): CustomerFormInput {
  const identification = customer?.identification ?? draft?.identification ?? "";
  return {
    customerId: customer?.id ?? null,
    idType: customer?.id_type ?? detectIdType(identification),
    identification,
    name: customer?.name ?? draft?.name ?? "",
    email: customer?.email ?? "",
    phone: customer?.phone ?? "",
    address: customer?.address ?? "",
  };
}

/**
 * Crear o editar un cliente en un solo paso corto: número, nombre y, si
 * los dan, teléfono y correo. El tipo (cédula, RUC o pasaporte) se reconoce
 * solo por el número; se puede cambiar a mano. La dirección queda plegada.
 */
export function CustomerFormDialog({
  restaurantId,
  open,
  onOpenChange,
  customer = null,
  draft,
  onSaved,
}: {
  restaurantId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Ficha a editar; null = cliente nuevo. */
  customer?: Customer | null;
  /** Lo que ya se escribió en la búsqueda (número o nombre). */
  draft?: CustomerDraft;
  onSaved: (customer: Customer) => void;
}) {
  "use no memo";
  const [typeTouched, setTypeTouched] = useState(false);
  const [showAddress, setShowAddress] = useState(Boolean(customer?.address));

  const {
    register,
    handleSubmit,
    control,
    reset,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CustomerFormInput>({
    resolver: zodResolver(customerFormSchema),
    defaultValues: emptyValues(customer, draft),
  });

  useEffect(() => {
    if (!open) return;
    reset(emptyValues(customer, draft));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reabrir el diálogo vuelve al estado inicial
    setTypeTouched(Boolean(customer));
    setShowAddress(Boolean(customer?.address));
  }, [open, customer, draft, reset]);

  const identification = useWatch({ control, name: "identification" }) ?? "";
  const idType = useWatch({ control, name: "idType" });
  const check = identification.trim() ? checkIdentification(identification, idType) : null;

  function onIdentificationChange(value: string) {
    setValue("identification", value, { shouldValidate: Boolean(errors.identification) });
    if (!typeTouched) setValue("idType", detectIdType(value));
  }

  function onSubmit(values: CustomerFormInput) {
    return saveCustomer({ ...values, restaurantId }).then((result) => {
      if (!result.ok) {
        const field = result.field === "identification" || result.field === "name" || result.field === "email" || result.field === "phone"
          ? result.field
          : "root";
        setError(field, { message: result.error });
        return;
      }
      notify.success(customer ? "Cliente actualizado" : "Cliente guardado");
      onSaved(result.data);
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-5 p-5 sm:max-w-md">
        <DialogHeader className="flex-row items-center gap-3 text-left">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <UserRound className="size-5" aria-hidden />
          </span>
          <div className="flex flex-col gap-0.5">
            <DialogTitle className="text-title-sm">{customer ? "Editar cliente" : "Nuevo cliente"}</DialogTitle>
            <DialogDescription className="text-body-sm">Sale en la nota de venta y sirve para facturar.</DialogDescription>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
          <Field>
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor="customer-id">Cédula, RUC o pasaporte</FieldLabel>
              <Controller
                control={control}
                name="idType"
                render={({ field }) => (
                  <SegmentedControl
                    aria-label="Tipo de identificación"
                    size="sm"
                    value={field.value}
                    onValueChange={(v) => {
                      setTypeTouched(true);
                      field.onChange(v);
                    }}
                    options={ID_TYPES.map((t) => ({ value: t, label: ID_TYPE_LABEL[t] }))}
                  />
                )}
              />
            </div>
            <div className="relative">
              <Input
                id="customer-id"
                autoFocus
                autoComplete="off"
                inputMode={idType === "PASAPORTE" ? "text" : "numeric"}
                placeholder={idType === "RUC" ? "13 números" : idType === "CEDULA" ? "10 números" : "Letras y números"}
                className="h-12 pr-11 text-lead tabular-nums tracking-wide"
                aria-invalid={Boolean(errors.identification)}
                {...register("identification", { onChange: (e) => onIdentificationChange(e.target.value) })}
              />
              {check?.ok && (
                <CheckCircle2
                  className="pointer-events-none absolute top-1/2 right-3.5 size-5 -translate-y-1/2 text-money-in"
                  aria-label={`${ID_TYPE_LABEL[check.type]} válida`}
                />
              )}
            </div>
            <FieldError errors={[errors.identification]} />
          </Field>

          <Field>
            <FieldLabel htmlFor="customer-name">Nombre o razón social</FieldLabel>
            <Input
              id="customer-name"
              autoComplete="off"
              autoCapitalize="words"
              className="h-12 text-body"
              aria-invalid={Boolean(errors.name)}
              {...register("name")}
            />
            <FieldError errors={[errors.name]} />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="customer-phone">
                Teléfono <span className="font-normal text-muted-foreground">(opcional)</span>
              </FieldLabel>
              <Input id="customer-phone" type="tel" inputMode="tel" autoComplete="off" className="h-12 text-body" {...register("phone")} />
              <FieldError errors={[errors.phone]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="customer-email">
                Correo <span className="font-normal text-muted-foreground">(opcional)</span>
              </FieldLabel>
              <Input id="customer-email" type="email" inputMode="email" autoComplete="off" className="h-12 text-body" {...register("email")} />
              <FieldError errors={[errors.email]} />
            </Field>
          </div>

          {showAddress ? (
            <Field>
              <FieldLabel htmlFor="customer-address">
                Dirección <span className="font-normal text-muted-foreground">(opcional)</span>
              </FieldLabel>
              <Input id="customer-address" autoComplete="off" className="h-12 text-body" {...register("address")} />
              <FieldError errors={[errors.address]} />
            </Field>
          ) : (
            <button
              type="button"
              onClick={() => setShowAddress(true)}
              className="flex min-h-11 items-center gap-2 self-start rounded-button px-1 text-body-sm font-semibold text-primary hover:underline"
            >
              <MapPin className="size-4" aria-hidden /> Agregar dirección
            </button>
          )}

          {errors.root && (
            <p role="alert" className="rounded-control bg-money-out-soft px-3 py-2 text-body-sm text-money-out-soft-foreground">
              {errors.root.message}
            </p>
          )}

          <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="ghost" className="h-12 px-5" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting} className="h-12 px-6 text-body font-semibold">
              {isSubmitting ? <Loader2 className="animate-spin" aria-hidden /> : customer ? null : <Plus aria-hidden />}
              {customer ? "Guardar cambios" : "Guardar cliente"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
