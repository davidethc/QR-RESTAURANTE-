"use client";

import { useState } from "react";
import { Loader2, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { saveSupplier } from "@/lib/actions/inventory";
import { notify } from "@/lib/notifications";
import type { Supplier } from "@/types/inventory";

/** Crear o editar un proveedor: con el nombre basta. */
export function SupplierFormDialog({
  restaurantId,
  open,
  onOpenChange,
  supplier = null,
  onSaved,
}: {
  restaurantId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supplier?: Supplier | null;
  onSaved: (supplier: Supplier) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[94dvh] gap-5 overflow-y-auto p-5 sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2 text-title-sm">
            <Truck className="size-5" aria-hidden /> {supplier ? "Editar proveedor" : "Nuevo proveedor"}
          </DialogTitle>
          <DialogDescription className="text-body-sm">Solo el nombre es necesario.</DialogDescription>
        </DialogHeader>
        {open && (
          <SupplierForm
            key={supplier?.id ?? "new"}
            restaurantId={restaurantId}
            supplier={supplier}
            onCancel={() => onOpenChange(false)}
            onSaved={(s) => {
              onOpenChange(false);
              onSaved(s);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function SupplierForm({
  restaurantId,
  supplier,
  onCancel,
  onSaved,
}: {
  restaurantId: string;
  supplier: Supplier | null;
  onCancel: () => void;
  onSaved: (supplier: Supplier) => void;
}) {
  const [values, setValues] = useState({
    name: supplier?.name ?? "",
    phone: supplier?.phone ?? "",
    taxId: supplier?.tax_id ?? "",
    notes: supplier?.notes ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    const r = await saveSupplier({ restaurantId, supplierId: supplier?.id ?? null, ...values });
    setPending(false);
    if (!r.ok) return setError(r.error);
    notify.success(supplier ? "Proveedor actualizado" : "Proveedor guardado");
    onSaved(r.data);
  }

  const field = (name: keyof typeof values) => ({
    id: `supplier-${name}`,
    value: values[name],
    autoComplete: "off",
    className: "h-12 text-body",
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setValues((v) => ({ ...v, [name]: e.target.value })),
  });

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field>
        <FieldLabel htmlFor="supplier-name">Nombre</FieldLabel>
        <Input autoFocus maxLength={80} placeholder="Ej: Granja San José" {...field("name")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="supplier-phone">Teléfono <Optional /></FieldLabel>
          <Input type="tel" inputMode="tel" maxLength={30} {...field("phone")} />
        </Field>
        <Field>
          <FieldLabel htmlFor="supplier-taxId">RUC o cédula <Optional /></FieldLabel>
          <Input inputMode="numeric" maxLength={20} {...field("taxId")} />
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor="supplier-notes">Nota <Optional /></FieldLabel>
        <Input maxLength={200} placeholder="Ej: entrega los martes" {...field("notes")} />
      </Field>
      <FieldError errors={error ? [{ message: error }] : []} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" className="h-12 px-5" onClick={onCancel}>Cancelar</Button>
        <Button type="submit" disabled={pending} className="h-12 px-6 text-body font-semibold">
          {pending && <Loader2 className="animate-spin" aria-hidden />} Guardar proveedor
        </Button>
      </div>
    </form>
  );
}

function Optional() {
  return <span className="font-normal text-muted-foreground">(opcional)</span>;
}
