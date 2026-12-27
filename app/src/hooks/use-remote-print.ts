"use client";

import { useCallback, useEffect, useRef } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { isPrintRequest, REMOTE_PRINT_TIMEOUT_MS, type RemotePrintResult } from "@/lib/remote-print";

const JOIN_POLL_MS = 150;

/**
 * Puente entre el celular del administrador y la computadora de la impresora.
 *
 * El celular no tiene impresora: pide la comanda por un canal privado
 * (`print:<restaurante>`, solo dueño y administrador) y la computadora que
 * imprime al llegar (`station`) contesta. Si nadie contesta, quien pidió se
 * entera: nunca queda creyendo que salió un papel que no salió.
 */
export function useRemotePrint({
  restaurantId,
  enabled,
  station,
  onRequest,
}: {
  restaurantId: string;
  enabled: boolean;
  /** Este equipo tiene la impresora y atiende los pedidos de los celulares. */
  station: boolean;
  /** `null`: otra pestaña de este equipo ya lo atendió y no hay que contestar. */
  onRequest: (requestId: string, ticketId: string) => Promise<boolean | null>;
}): (ticketId: string) => Promise<RemotePrintResult> {
  const channelRef = useRef<RealtimeChannel | null>(null);
  const joined = useRef(false);
  const waiting = useRef(new Map<string, (ok: boolean) => void>());
  const latest = useRef({ station, onRequest });
  useEffect(() => {
    latest.current = { station, onRequest };
  });

  useEffect(() => {
    if (!enabled) return;
    const supabase = createClient();
    let cancelled = false;

    void (async () => {
      await supabase.realtime.setAuth();
      if (cancelled) return;
      const channel = supabase
        .channel(`print:${restaurantId}`, { config: { private: true } })
        .on("broadcast", { event: "print" }, async ({ payload }) => {
          if (!latest.current.station || !isPrintRequest(payload)) return;
          const ok = await latest.current.onRequest(payload.id, payload.ticketId);
          if (ok === null) return;
          void channel.send({ type: "broadcast", event: "printed", payload: { id: payload.id, ok } });
        })
        .on("broadcast", { event: "printed" }, ({ payload }) => {
          waiting.current.get(payload?.id)?.(payload?.ok === true);
        });
      channelRef.current = channel;
      channel.subscribe((status) => {
        joined.current = status === "SUBSCRIBED";
      });
    })();

    return () => {
      cancelled = true;
      joined.current = false;
      if (channelRef.current) void supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    };
  }, [enabled, restaurantId]);

  return useCallback(async (ticketId: string) => {
    const deadline = Date.now() + REMOTE_PRINT_TIMEOUT_MS;
    // El celular recién desbloqueado tarda un momento en volver a conectarse.
    while (!joined.current && Date.now() < deadline) await new Promise((r) => setTimeout(r, JOIN_POLL_MS));
    const channel = channelRef.current;
    if (!joined.current || !channel) return "offline";

    const id = crypto.randomUUID();
    return new Promise<RemotePrintResult>((resolve) => {
      const done = (result: RemotePrintResult) => {
        clearTimeout(timer);
        waiting.current.delete(id);
        resolve(result);
      };
      const timer = setTimeout(() => done("no-answer"), REMOTE_PRINT_TIMEOUT_MS);
      waiting.current.set(id, (ok) => done(ok ? "printing" : "not-found"));
      void channel.send({ type: "broadcast", event: "print", payload: { id, ticketId } });
    });
  }, []);
}
