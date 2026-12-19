"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { setInventorySettings } from "@/lib/actions/inventory";
import { notify } from "@/lib/notifications";

/** Pausar el inventario o dejar de marcar agotados solo. */
export function InventorySettingsButton({
  restaurantId,
  enabled,
  autoSoldOut,
}: {
  restaurantId: string;
  enabled: boolean;
  autoSoldOut: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function save(next: { enabled: boolean; autoSoldOut: boolean }, message: string) {
    startTransition(async () => {
      const r = await setInventorySettings({ restaurantId, ...next });
      if (!r.ok) return notify.error(r.error);
      notify.success(message);
      router.refresh();
    });
  }

  return (
    <>
      <Button variant="outline" className="h-12 px-3.5" aria-label="Ajustes del inventario" onClick={() => setOpen(true)}>
        <Settings2 aria-hidden />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="gap-4 p-5 sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="flex items-center gap-2 text-title-sm">
              Ajustes del inventario {pending && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Guardando" />}
            </DialogTitle>
            <DialogDescription className="text-body-sm">Los cambios se aplican al momento.</DialogDescription>
          </DialogHeader>
          <ToggleRow
            id="inv-auto"
            title="Marcar agotado solo"
            description="Cuando un insumo no alcanza para una porción, el plato sale agotado en la carta. Vuelve al registrar la compra."
            checked={autoSoldOut}
            disabled={pending || !enabled}
            onChange={(v) => save({ enabled, autoSoldOut: v }, v ? "Los platos se marcarán agotados solos" : "Ya no se marcan agotados solos")}
          />
          <ToggleRow
            id="inv-enabled"
            title="Descontar con cada pedido"
            description="En pausa, los pedidos no gastan insumos. Al volver a encenderlo, haz un conteo para ponerlo al día."
            checked={enabled}
            disabled={pending}
            onChange={(v) => save({ enabled: v, autoSoldOut }, v ? "Inventario activo" : "Inventario en pausa")}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

export function ToggleRow({
  id,
  title,
  description,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-3 rounded-card border border-border bg-card p-4 has-disabled:cursor-not-allowed has-disabled:opacity-60">
      <span className="min-w-0 flex-1">
        <span className="block text-body font-semibold text-foreground">{title}</span>
        <span className="mt-0.5 block text-body-sm text-muted-foreground">{description}</span>
      </span>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} className="mt-1" />
    </label>
  );
}
