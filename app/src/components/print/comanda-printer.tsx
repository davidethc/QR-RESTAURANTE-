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
import { serviceLabel, type ComandaMoney, type KitchenTicket } from "@/lib/kds";
import { notify } from "@/lib/notifications";
import { comandaCopies, printedComandas, type ComandaCopy } from "@/lib/printed-comandas";
import { readComandaMoney, readKitchenTicket, readKitchenTickets, readPrintingSettings } from "@/lib/queries/staff-client";
import type { PrintFontSize } from "@/types/printing";

interface ComandaPrinterValue {
  /** Imprime ya, en esta misma pantalla: sin pestaña nueva ni esperar al servidor. */
  print: (ticket: KitchenTicket) => void;
  /** Igual que `print`, desde una pantalla que solo conoce el id (Mesas). */
  printById: (ticketId: string) => Promise<void>;
  printed: ReadonlySet<string>;
  /** Este equipo imprime solo cada comanda nueva apenas llega. */
  auto: boolean;
  setAuto: (on: boolean) => void;
}

/** Un papel por imprimir. */
interface PrintJob {
  ticket: KitchenTicket;
  copy: ComandaCopy | null;
  money: ComandaMoney | null;
}

const ComandaPrinterContext = createContext<ComandaPrinterValue | null>(null);

/** `null` fuera del proveedor o sin permiso de imprimir (cocina, mesero). */
export function useComandaPrinter(): ComandaPrinterValue | null {
  return useContext(ComandaPrinterContext);
}

const NOTICE_MS = 30_000;
const BACKGROUND_TAB_DELAY_MS = 600;
/** Dos intentos de leer los precios; si ninguno llega, la comanda sale igual. */
const MONEY_TIMEOUT_MS = 2500;
const FALLBACK_SETTINGS = { fontSize: "normal" as PrintFontSize, timeZone: "America/Guayaquil" };

async function comandaMoneyOrNull(ticketId: string): Promise<ComandaMoney | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const timeout = new Promise<null>((resolve) => window.setTimeout(() => resolve(null), MONEY_TIMEOUT_MS));
    const money = await Promise.race([readComandaMoney(ticketId).catch(() => null), timeout]);
    if (money) return money;
  }
  return null;
}

/**
 * Impresora de comandas del administrador (la impresora está en caja).
 *
 * - Imprime en la misma pantalla: arma la comanda en una capa que solo existe
 *   en papel y llama a `window.print()`. Antes cada "Imprimir" abría una
 *   pestaña nueva que tardaba ~2 s en cargar antes del diálogo.
 * - Avisa de cada comanda nueva desde CUALQUIER pantalla (sonido y "Imprimir"
 *   en el aviso), así el administrador puede quedarse en Caja.
 * - Con "Imprimir al llegar" (de entrada activado en una computadora) la imprime
 *   sola, venga de Caja, de Mesas o del celular del mesero. Junto con Chrome en modo `--kiosk-printing` sale directo, sin diálogo.
 * - Saca dos papeles por comanda, "Cocina" y "Copia caja" (en Configuración →
 *   Impresión se deja en uno). Cada papel es una impresión aparte y no un salto
 *   de página: así la impresora térmica corta entre los dos como siempre.
 * - Cada papel lleva el nombre del cliente, si lo dieron, el precio de cada
 *   plato y el total.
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
  const [queue, setQueue] = useState<PrintJob[]>([]);
  const [settings, setSettings] = useState<typeof FALLBACK_SETTINGS | null>(null);
  const settingsLoading = useRef(false);

  const loadSettings = useCallback(() => {
    if (settingsLoading.current) return;
    settingsLoading.current = true;
    readPrintingSettings(restaurantId)
      .then((s) => setSettings({ fontSize: s.kitchen_ticket_font_size, timeZone: s.restaurant.timezone }))
      .catch(() => setSettings(FALLBACK_SETTINGS));
  }, [restaurantId]);

  /** Comandas esperando sus precios: un segundo toque no las manda dos veces. */
  const preparing = useRef(new Set<string>());
  const print = useCallback(
    (ticket: KitchenTicket) => {
      const id = ticket.ticket_id;
      if (preparing.current.has(id)) return;
      preparing.current.add(id);
      loadSettings();
      void comandaMoneyOrNull(id).then((money) => {
        preparing.current.delete(id);
        const jobs = comandaCopies(printedComandas.getSnapshot().copies).map((copy) => ({ ticket, copy, money }));
        setQueue((q) => (q.some((j) => j.ticket.ticket_id === id) ? q : [...q, ...jobs]));
      });
    },
    [loadSettings]
  );

  const printById = useCallback(
    async (ticketId: string) => {
      const ticket = await readKitchenTicket(restaurantId, ticketId).catch(() => null);
      if (ticket) print(ticket);
      else notify.error("No se pudo leer la comanda. Intenta de nuevo.");
    },
    [restaurantId, print]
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
      printedComandas.markPrinted(current.ticket.ticket_id);
      setQueue((q) => q.filter((j) => j !== current));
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
  const autoRef = useRef(store.auto);
  const printedRef = useRef(store.printed);
  useEffect(() => {
    autoRef.current = store.auto;
    printedRef.current = store.printed;
  });

  /** Avisa de la comanda (y la imprime si este equipo imprime al llegar). */
  const act = useCallback(
    (ticket: KitchenTicket) => {
      if (printedRef.current.has(ticket.ticket_id) || !printedComandas.claim(ticket.ticket_id)) return;
      playAlertSound();
      const place = serviceLabel(ticket);
      const items = ticket.lines.reduce((n, l) => n + l.quantity, 0);
      const description = items === 0 ? "Cambio en el pedido" : `${items} ${items === 1 ? "producto" : "productos"}`;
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
      // Varias pestañas del panel abiertas: un candado por comanda hace que
      // solo una avise o imprima. Gana la que se está mirando: las de fondo
      // esperan un poco antes de pedir el candado.
      const run = () =>
        navigator.locks
          ? void navigator.locks.request(`monky-comanda-${ticket.ticket_id}`, async () => act(ticket))
          : act(ticket);
      if (document.visibilityState === "visible") run();
      else window.setTimeout(run, BACKGROUND_TAB_DELAY_MS);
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
    () => (enabled ? { print, printById, printed: store.printed, auto: store.auto, setAuto } : null),
    [enabled, print, printById, store.printed, store.auto, setAuto]
  );

  return (
    <ComandaPrinterContext.Provider value={value}>
      {children}
      {current &&
        settings &&
        createPortal(
          <div data-comanda-print>
            <style>{`@page { size: 80mm auto; margin: 0; }`}</style>
            <KitchenPrintTicket
              ticket={current.ticket}
              copy={current.copy}
              money={current.money}
              fontSize={settings.fontSize}
              timeZone={settings.timeZone}
              framed={false}
            />
          </div>,
          document.body
        )}
    </ComandaPrinterContext.Provider>
  );
}
