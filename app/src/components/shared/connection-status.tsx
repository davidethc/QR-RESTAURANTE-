"use client";

import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";

/** Al abrir una pantalla el canal tarda 1-2 s en conectar: no es un corte. */
const GRACE_MS = 4000;

/**
 * Si el panel está recibiendo cambios en vivo.
 *
 * Existe porque el fallo más peligroso de una comanda es el
 * silencioso: si el WebSocket muere, la pantalla se queda igual de
 * tranquila que si de verdad no hubiera pedidos, y el mesero no tiene
 * forma de distinguir "no ha entrado nada" de "no me está llegando
 * nada". Un punto verde antes del servicio vale más que cualquier
 * mensaje de error después.
 *
 * Desconectado no significa perdido: la red de seguridad de
 * `useStaffRealtime` sigue trayendo los cambios cada 20 s. Por eso el
 * aviso dice "reintentando" y no "error" — el trabajo continúa, solo
 * deja de ser instantáneo.
 *
 * El aviso amarillo sale solo si la desconexión dura más de 4 s: al entrar
 * a una pantalla el canal siempre tarda un poco, y antes eso mostraba "Sin
 * conexión" en cada carga y asustaba sin motivo. Mientras tanto dice
 * "conectando…" en gris.
 */
export function ConnectionStatus({
  connected,
  className,
}: {
  connected: boolean;
  className?: string;
}) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (connected) return;
    const id = window.setTimeout(() => setLate(true), GRACE_MS);
    return () => {
      window.clearTimeout(id);
      setLate(false);
    };
  }, [connected]);

  if (connected || !late) {
    return (
      <span
        className={cn(
          "flex shrink-0 items-center gap-1.5 text-caption font-medium text-muted-foreground",
          className
        )}
      >
        <span
          aria-hidden
          className={cn("size-1.5 rounded-full", connected ? "bg-success-indicator" : "animate-pulse bg-muted-foreground")}
        />
        {connected ? "en vivo" : "conectando…"}
      </span>
    );
  }

  return (
    <span
      role="status"
      className={cn(
        "flex shrink-0 items-center gap-1.5 rounded-badge bg-warning-soft px-2.5 py-1 text-caption font-medium text-warning-soft-foreground",
        className
      )}
    >
      <WifiOff className="size-3.5" strokeWidth={1.75} />
      Sin conexión — reintentando…
    </span>
  );
}
