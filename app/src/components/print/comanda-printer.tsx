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
import { comandaCopies, printedComandas, type ComandaCopy } from "@/lib/printed-comandas";
import { readKitchenTickets, readPrintingSettings } from "@/lib/queries/staff-client";
import type { PrintFontSize } from "@/types/printing";

interface ComandaPrinterValue {
  /** Imprime ya, en esta misma pantalla: sin pestaña nueva ni esperar al servidor. */
  print: (ticket: KitchenTicket) => void;
  /**
   * Imprime sola la comanda que se acaba de mandar desde este equipo, sin
   * esperar el aviso. `id` es el de la comanda o el del pedido.
   */
  printSent: (id: string) => Promise<void>;
  printed: ReadonlySet<string>;
  /** Este equipo imprime solo cada comanda nueva apenas llega. */
  auto: boolean;
  setAuto: (on: boolean) => void;
}

/** Un papel por imprimir. */
interface PrintJob {
  ticket: KitchenTicket;
  copy: ComandaCopy | null;
}

const ComandaPrinterContext = createContext<ComandaPrinterValue | null>(null);

/** `null` fuera del proveedor o sin permiso de imprimir (cocina, mesero). */
export function useComandaPrinter(): ComandaPrinterValue | null {
  return useContext(ComandaPrinterContext);
}

const NOTICE_MS = 30_000;
const BACKGROUND_TAB_DELAY_MS = 600;
/** Tope de `get_kitchen_tickets`: la comanda recién mandada es la última de la lista. */
const MAX_PENDING = 200;
const FALLBACK_SETTINGS = { fontSize: "normal" as PrintFontSize, timeZone: "America/Guayaquil" };

const noticeId = (ticketId: string) => `comanda-${ticketId}`;

/** En un celular no hay impresora: la comanda la avisa la computadora de caja. */
const isPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

/**
 * Impresora de comandas del administrador (la impresora está en caja).
 *
 * - Imprime en la misma pantalla: arma la comanda en una capa que solo existe
 *   en papel y llama a `window.print()`. Antes cada "Imprimir" abría una
 *   pestaña nueva que tardaba ~2 s en cargar antes del diálogo.
 * - Avisa de cada comanda nueva desde CUALQUIER pantalla (sonido y "Imprimir"
 *   en el aviso), así el administrador puede quedarse en Caja.
 * - Lo que se manda desde este equipo (venta de Caja, mesa, producto agregado
 *   al cobrar) se imprime solo, siempre: quien vende no va a Cocina a imprimir.
 * - Con "Imprimir al llegar" activado en este equipo, imprime solas también las
 *   que mandan los meseros.
 * - Con Chrome en modo `--kiosk-printing` sale directo, sin diálogo.
 * - Saca dos papeles por comanda, "Cocina" y "Copia caja" (en Configuración →
 *   Impresión se deja en uno). Cada papel es una impresión aparte y no un salto
 *   de página: así la impresora térmica corta entre los dos como siempre.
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

  const print = useCallback(
    (ticket: KitchenTicket) => {
      loadSettings();
      const jobs = comandaCopies(printedComandas.getSnapshot().copies).map((copy) => ({ ticket, copy }));
      setQueue((q) => (q.some((j) => j.ticket.ticket_id === ticket.ticket_id) ? q : [...q, ...jobs]));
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
  /** Comandas o pedidos mandados desde aquí: se imprimen solos, no se avisan. */
  const sent = useRef(new Set<string>());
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
      const description = `${items} ${items === 1 ? "producto" : "productos"}`;
      if (autoRef.current) {
        print(ticket);
        toast.success(`Imprimiendo comanda · ${place}`, { description, duration: 4000 });
        return;
      }
      toast.info(`Nueva comanda · ${place}`, {
        id: noticeId(ticket.ticket_id),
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
      if (sent.current.has(t.ticket_id) || sent.current.has(t.order_id)) continue;
      announce(t);
    }
  }, [enabled, restaurantId, announce]);

  const printSent = useCallback(
    async function send(id: string) {
      if (isPhone()) return;
      sent.current.add(id);
      try {
        const data = await readKitchenTickets({ restaurantId, status: "pending", limit: MAX_PENDING });
        if (!data.kds_enabled) return;
        const mine = data.tickets.filter((t) => t.ticket_id === id || t.order_id === id);
        if (mine.length === 0) throw new Error("La comanda no está en cocina");
        for (const t of mine) {
          // El evento en vivo pudo ganarle a la respuesta del pedido: se quita
          // su aviso, y si ya salió por "Imprimir al llegar" no se repite.
          printedComandas.claim(t.ticket_id);
          toast.dismiss(noticeId(t.ticket_id));
          if (!printedComandas.getSnapshot().printed.has(t.ticket_id)) print(t);
        }
      } catch {
        toast.error("La comanda no se imprimió", {
          description: "El pedido sí se guardó y está en Cocina.",
          duration: NOTICE_MS,
          action: { label: "Imprimir", onClick: () => void send(id) },
        });
      }
    },
    [restaurantId, print]
  );

  useLiveEvents(["tickets"], check);
  useEffect(() => {
    const id = window.setTimeout(() => void check(), 0);
    return () => window.clearTimeout(id);
  }, [check]);

  const setAuto = useCallback((on: boolean) => printedComandas.setAuto(on), []);
  const value = useMemo<ComandaPrinterValue | null>(
    () => (enabled ? { print, printSent, printed: store.printed, auto: store.auto, setAuto } : null),
    [enabled, print, printSent, store.printed, store.auto, setAuto]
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
