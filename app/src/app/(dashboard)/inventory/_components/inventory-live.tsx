"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useLiveEvents } from "@/app/(dashboard)/_components/staff-live-provider";

/**
 * El stock se mueve con los pedidos: cuando entra, se cancela o se entrega
 * uno, se vuelve a pedir la pantalla (fusionando las ráfagas). No abre canal
 * propio, usa el del panel. Al contar se usa una espera corta, porque la
 * diferencia se mide contra el stock que hay en pantalla.
 */
export function InventoryLive({ delayMs = 2000 }: { delayMs?: number }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useLiveEvents(["orders", "availability"], () => {
    if (timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      router.refresh();
    }, delayMs);
  });

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  return null;
}
