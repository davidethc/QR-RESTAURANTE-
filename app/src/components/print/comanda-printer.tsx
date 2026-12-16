"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { useLiveEvents } from "@/app/(dashboard)/_components/staff-live-provider";
import { KitchenPrintTicket } from "@/components/print/kitchen-ticket";
import { playAlertSound } from "@/lib/alert-sound";
import { serviceLabel, type KitchenTicket } from "@/lib/kds";
import { printedComandas } from "@/lib/printed-comandas";
import { readKitchenTickets, readPrintingSettings } from "@/lib/queries/staff-client";
import type { PrintFontSize } from "@/types/printing";

interface ComandaPrinterValue {
  /** Imprime ya, en esta misma pantalla: sin pestaña nueva ni esperar al servidor. */
  print: (ticket: KitchenTicket) => void;
  printed: ReadonlySet<string>;
  /** Este equipo imprime solo cada comanda nueva apenas llega. */
  auto: boolean;
  setAuto: (on: boolean) => void;
}

const ComandaPrinterContext = createContext<ComandaPrinterValue | null>(null);

/** `null` fuera del proveedor o sin permiso de imprimir (cocina, mesero). */
export function useComandaPrinter(): ComandaPrinterValue | null {
  return useContext(ComandaPrinterContext);
}

/** Varias pestañas del panel abiertas: solo la primera avisa o imprime. */
const CLAIM_CHANNEL = "monky-comandas";
const NOTICE_MS = 30_000;
const BACKGROUND_TAB_DELAY_MS = 600;
const FALLBACK_SETTINGS = { fontSize: "normal" as PrintFontSize, timeZone: "America/Guayaquil" };

/**
 * Impresora de comandas del administrador (la impresora está en caja).
 *
 * - Imprime en la misma pantalla: arma la comanda en una capa que solo existe
 *   en papel y llama a `window.print()`. Antes cada "Imprimir" abría una
 *   pestaña nueva que tardaba ~2 s en cargar antes del diálogo.
 * - Avisa de cada comanda nueva desde CUALQUIER pantalla (sonido y "Imprimir"
 *   en el aviso), así el administrador puede quedarse en Caja.
 * - Con "Imprimir al llegar" activado en este equipo, la imprime sola. Junto
 *   con Chrome en modo `--kiosk-printing` sale directo, sin diálogo.
 * - Recuerda en este equipo qué comandas ya se imprimieron ("Reimprimir").
 */
export function ComandaPrinter({
  restaurantId,
  enabled,
  children,
}: {
  restaurantId: string;
  enabled: boolean;
  children: ReactNode;
}) {
  const store = useSyncExternalStore(
    printedComandas.subscribe,
    printedComandas.getSnapshot,
    printedComandas.getServerSnapshot
  );
  const [queue, setQueue] = useState<KitchenTicket[]>([]);
  const [settings, setSettings] = useState<typeof FALLBACK_SETTINGS | null>(null);
  const settingsLoading = useRef(false);

  const loadSettings = useCallback(() => {
    if (settingsLoading.current) return;
    settingsLoading.current = true;
    readPrintingSettings(restaurantId)
      .then((s) => setSettings({ fontSize: s.kitchen_ticket_font_size, timeZone: s.restaurant.timezone }))
      .catch(() => setSettings(FALLBACK_SETTINGS));
  }, [restaurantId]);

  const print = useCallback(
    (ticket: KitchenTicket) => {
      loadSettings();
      setQueue((q) => (q.some((t) => t.ticket_id === ticket.ticket_id) ? q : [...q, ticket]));
    },
    [loadSettings]
  );

  const current = settings ? queue[0] : undefined;

  useEffect(() => {
    if (!current) return;
    const root = document.documentElement;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      root.classList.remove("comanda-printing");
      printedComandas.markPrinted(current.ticket_id);
      setQueue((q) => q.filter((t) => t.ticket_id !== current.ticket_id));
    };
    root.classList.add("comanda-printing");
    window.addEventListener("afterprint", finish, { once: true });
    // Un cuadro para que la comanda ya esté pintada; en Chrome `print()`
    // espera a que se cierre el diálogo (o sale directo en modo kiosco).
    const frame = window.requestAnimationFrame(() => {
      window.print();
      window.setTimeout(finish, 300);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("afterprint", finish);
      root.classList.remove("comanda-printing");
    };
  }, [current]);

  // ── Comandas nuevas ────────────────────────────────────────────────
  const seen = useRef<Set<string> | null>(null);
  const bus = useRef<BroadcastChannel | null>(null);
  const claimed = useRef<Set<string>>(new Set());
  const autoRef = useRef(store.auto);
  const printedRef = useRef(store.printed);
  useEffect(() => {
    autoRef.current = store.auto;
    printedRef.current = store.printed;
  });

  useEffect(() => {
    if (!enabled || typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(CLAIM_CHANNEL);
    channel.onmessage = (e: MessageEvent<string>) => void claimed.current.add(e.data);
    bus.current = channel;
    return () => {
      channel.close();
      bus.current = null;
    };
  }, [enabled]);

  /** Avisa de la comanda (y la imprime si este equipo imprime al llegar). */
  const act = useCallback(
    (ticket: KitchenTicket) => {
      if (claimed.current.has(ticket.ticket_id) || printedRef.current.has(ticket.ticket_id)) return;
      claimed.current.add(ticket.ticket_id);
      bus.current?.postMessage(ticket.ticket_id);
      playAlertSound();
      const place = serviceLabel(ticket);
      const items = ticket.lines.reduce((n, l) => n + l.quantity, 0);
      const description = `${items} ${items === 1 ? "producto" : "productos"}`;
      if (autoRef.current) {
        print(ticket);
        toast.success(`Imprimiendo comanda · ${place}`, { description, duration: 4000 });
        return;
      }
      toast.info(`Nueva comanda · ${place}`, {
        description,
        duration: NOTICE_MS,
        action: { label: "Imprimir", onClick: () => print(ticket) },
      });
    },
    [print]
  );

  const announce = useCallback(
    (ticket: KitchenTicket) => {
      // Con varias pestañas abiertas, gana la que se está mirando: las de
      // fondo esperan un poco y solo actúan si nadie más lo hizo.
      if (document.visibilityState === "visible") act(ticket);
      else window.setTimeout(() => act(ticket), BACKGROUND_TAB_DELAY_MS);
    },
    [act]
  );

  const check = useCallback(async () => {
    if (!enabled) return;
    let tickets: KitchenTicket[];
    try {
      const data = await readKitchenTickets({ restaurantId, status: "pending" });
      if (!data.kds_enabled) return;
      tickets = data.tickets;
    } catch {
      return;
    }
    // La primera lectura solo fija lo que ya estaba: nunca avisa ni imprime
    // comandas que entraron antes de abrir el panel.
    if (!seen.current) {
      seen.current = new Set(tickets.map((t) => t.ticket_id));
      return;
    }
    for (const t of tickets) {
      if (seen.current.has(t.ticket_id)) continue;
      seen.current.add(t.ticket_id);
      announce(t);
    }
  }, [enabled, restaurantId, announce]);

  useLiveEvents(["tickets"], check);
  useEffect(() => {
    const id = window.setTimeout(() => void check(), 0);
    return () => window.clearTimeout(id);
  }, [check]);

  const setAuto = useCallback((on: boolean) => printedComandas.setAuto(on), []);
  const value = useMemo<ComandaPrinterValue | null>(
    () => (enabled ? { print, printed: store.printed, auto: store.auto, setAuto } : null),
    [enabled, print, store.printed, store.auto, setAuto]
  );

  return (
    <ComandaPrinterContext.Provider value={value}>
      {children}
      {current &&
        settings &&
        createPortal(
          <div data-comanda-print>
            <style>{`@page { size: 80mm auto; margin: 0; }`}</style>
            <KitchenPrintTicket ticket={current} fontSize={settings.fontSize} timeZone={settings.timeZone} framed={false} />
          </div>,
          document.body
        )}
    </ComandaPrinterContext.Provider>
  );
}
