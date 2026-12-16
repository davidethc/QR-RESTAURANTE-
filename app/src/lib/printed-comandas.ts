"use client";

/**
 * Qué comandas ya salieron por la impresora de ESTE equipo, y si este equipo
 * las imprime solas al llegar. Vive en localStorage (por equipo, no por
 * cuenta): la impresora está conectada a una computadora concreta, la de
 * caja, y es ahí donde importa no imprimir dos veces la misma comanda.
 *
 * Se lee con `useSyncExternalStore`. Las otras pestañas del mismo navegador se
 * enteran por el evento `storage`.
 */

const PRINTED_KEY = "monky:comandas-impresas";
const AUTO_KEY = "monky:comandas-auto";
const CLAIMED_KEY = "monky:comandas-avisadas";
/** Una comanda impresa se olvida a las 36 h: para entonces ya salió de cocina. */
const TTL_MS = 36 * 60 * 60 * 1000;

export interface PrintedComandas {
  printed: ReadonlySet<string>;
  auto: boolean;
}

const SERVER_SNAPSHOT: PrintedComandas = { printed: new Set(), auto: false };
let snapshot: PrintedComandas | null = null;
const listeners = new Set<() => void>();

function readPrinted(key = PRINTED_KEY): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as unknown) : {};
    if (!parsed || typeof parsed !== "object") return {};
    const now = Date.now();
    const fresh: Record<string, number> = {};
    for (const [id, at] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof at === "number" && now - at < TTL_MS) fresh[id] = at;
    }
    return fresh;
  } catch {
    return {};
  }
}

function load(): PrintedComandas {
  let auto = false;
  try {
    auto = window.localStorage.getItem(AUTO_KEY) === "1";
  } catch {
    // Sin localStorage (modo privado estricto): nada se recuerda.
  }
  return { printed: new Set(Object.keys(readPrinted())), auto };
}

function emit() {
  snapshot = load();
  listeners.forEach((l) => l());
}

function onStorage(e: StorageEvent) {
  if (e.key === PRINTED_KEY || e.key === AUTO_KEY) emit();
}

export const printedComandas = {
  subscribe(listener: () => void) {
    if (listeners.size === 0) window.addEventListener("storage", onStorage);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) window.removeEventListener("storage", onStorage);
    };
  },
  getSnapshot(): PrintedComandas {
    if (!snapshot) snapshot = load();
    return snapshot;
  },
  getServerSnapshot(): PrintedComandas {
    return SERVER_SNAPSHOT;
  },
  markPrinted(ticketId: string) {
    try {
      const all = readPrinted();
      all[ticketId] = Date.now();
      window.localStorage.setItem(PRINTED_KEY, JSON.stringify(all));
    } catch {
      // Lleno o bloqueado: la comanda ya salió igual.
    }
    emit();
  },
  /**
   * Reserva el aviso de una comanda para esta pestaña. Lee localStorage en
   * el momento (no la copia en memoria): con el candado de `navigator.locks`
   * alrededor, la segunda pestaña ya ve la reserva de la primera y no avisa
   * ni imprime otra vez.
   */
  claim(ticketId: string): boolean {
    try {
      const all = readPrinted(CLAIMED_KEY);
      if (all[ticketId]) return false;
      all[ticketId] = Date.now();
      window.localStorage.setItem(CLAIMED_KEY, JSON.stringify(all));
    } catch {
      // Sin localStorage: avisa igual (mejor dos avisos que ninguno).
    }
    return true;
  },
  setAuto(on: boolean) {
    try {
      if (on) window.localStorage.setItem(AUTO_KEY, "1");
      else window.localStorage.removeItem(AUTO_KEY);
    } catch {
      // Sin localStorage no se puede recordar la preferencia.
    }
    emit();
  },
};
