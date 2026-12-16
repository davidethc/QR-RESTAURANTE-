"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChefHat, Loader2, MessageCircle, QrCode, UserCheck } from "lucide-react";
import { ChoiceCards } from "@/components/shared/choice-card";
import { notify } from "@/lib/notifications";
import { setQrOrderMode, type QrOrderMode } from "@/lib/actions/qr-settings";
import { SettingsCard } from "./settings-card";

const SAVED: Record<QrOrderMode, string> = {
  whatsapp: "El cliente solo llama al mesero o pide por WhatsApp",
  approval: "Los pedidos QR esperarán aprobación",
  direct: "Los pedidos QR pasan directo a cocina",
};

/** Qué puede hacer el cliente desde el QR de la mesa. Se guarda al elegir. */
export function QrSettingsForm({ restaurantId, mode: initialMode }: { restaurantId: string; mode: QrOrderMode }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [mode, setMode] = useState(initialMode);

  function change(next: QrOrderMode) {
    if (isPending || next === mode) return;
    const previous = mode;
    setMode(next);
    startTransition(async () => {
      const result = await setQrOrderMode(restaurantId, next);
      if (!result.ok) {
        setMode(previous);
        notify.error(result.error);
        return;
      }
      notify.success(SAVED[next]);
      router.refresh();
    });
  }

  return (
    <SettingsCard
      id="settings-qr"
      title="Pedidos por QR"
      help="Qué puede hacer tu cliente desde el código de la mesa. Se guarda al elegir."
      icon={QrCode}
      tone="attention"
      aside={
        isPending ? (
          <span role="status" className="flex items-center gap-1.5 text-meta text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Guardando…
          </span>
        ) : null
      }
    >
      <ChoiceCards<QrOrderMode>
        label="Pedidos QR"
        columns={3}
        size="md"
        value={mode}
        onChange={change}
        options={[
          {
            value: "whatsapp",
            title: "Mesero y WhatsApp",
            description: "El cliente ve la carta, llama al mesero o manda su pedido por WhatsApp. No carga pedidos.",
            icon: MessageCircle,
            tone: "info",
            disabled: isPending,
          },
          {
            value: "approval",
            title: "El mesero aprueba",
            description: "El cliente pide; cada pedido espera en Pedidos antes de llegar a cocina.",
            icon: UserCheck,
            tone: "attention",
            disabled: isPending,
          },
          {
            value: "direct",
            title: "Directo a cocina",
            description: "El cliente pide y llega a cocina sin pasar por el mesero.",
            icon: ChefHat,
            tone: "money-in",
            disabled: isPending,
          },
        ]}
      />
    </SettingsCard>
  );
}
