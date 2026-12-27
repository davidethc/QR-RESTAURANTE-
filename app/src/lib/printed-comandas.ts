"use client";

/**
 * Qué comandas ya salieron por la impresora de ESTE equipo, si este equipo las
 * imprime solas al llegar y cuántas copias saca de cada una. Vive en localStorage (por equipo, no por
 * cuenta): la impresora está conectada a una computadora concreta, la de
 * caja, y es ahí donde importa no imprimir dos veces la misma comanda.
 *
 * Se lee con `useSyncExternalStore`. Las otras pestañas del mismo navegador se
 * enteran por el evento `storage`.
 */

const PRINTED_KEY = "monky:comandas-impresas";
const AUTO_KEY = "monky:comandas-auto";
const CLAIMED_KEY = "monky:comandas-avisadas";
const COPIES_KEY = "monky:comandas-copias";
/** Una comanda impresa se olvida a las 36 h: para entonces ya salió de cocina. */
const TTL_MS = 36 * 60 * 60 * 1000;

export type ComandaCopies = 1 | 2;
/** A quién le toca el papel: se imprime arriba para no confundirlos. */
export type ComandaCopy = "kitchen" | "cash";

/** Dos por defecto: una la trabaja cocina y la otra queda en caja para cuadrar. */
const DEFAULT_COPIES: ComandaCopies = 2;

export interface PrintedComandas {
  printed: ReadonlySet<string>;
  auto: boolean;
  copies: ComandaCopies;
}

/** Papeles que salen por comanda, en orden. Con uno solo no hace falta rótulo. */
export function comandaCopies(copies: ComandaCopies): (ComandaCopy | null)[] {
  return copies === 2 ? ["kitchen", "cash"] : [null];
}

const SERVER_SNAPSHOT: PrintedComandas = { printed: new Set(), auto: false, copies: DEFAULT_COPIES };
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

/**
 * Las comandas salen solas en una computadora mientras nadie lo apague: quien
 * manda el pedido no tiene que ir a imprimirlo. En un celular no hay impresora.
 */
export function isHandheld(): boolean {
  return /Android|iPhone|iPad|iPod/i.test(window.navigator?.userAgent ?? "");
}

function load(): PrintedComandas {
  let auto = !isHandheld();
  let copies: ComandaCopies = DEFAULT_COPIES;
  try {
    const chosen = window.localStorage.getItem(AUTO_KEY);
    if (chosen !== null) auto = chosen === "1";
    if (window.localStorage.getItem(COPIES_KEY) === "1") copies = 1;
  } catch {
    // Sin localStorage (modo privado estricto): nada se recuerda.
  }
  return { printed: new Set(Object.keys(readPrinted())), auto, copies };
}

function emit() {
  snapshot = load();
  listeners.forEach((l) => l());
}

function onStorage(e: StorageEvent) {
  if (e.key === PRINTED_KEY || e.key === AUTO_KEY || e.key === COPIES_KEY) emit();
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
      window.localStorage.setItem(AUTO_KEY, on ? "1" : "0");
    } catch {
      // Sin localStorage no se puede recordar la preferencia.
    }
    emit();
  },
  setCopies(copies: ComandaCopies) {
    try {
      window.localStorage.setItem(COPIES_KEY, String(copies));
    } catch {
      // Sin localStorage no se puede recordar la preferencia.
    }
    emit();
  },
};
