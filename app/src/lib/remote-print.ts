/** Lo que contesta la computadora de la impresora a un celular que pide una comanda. */
export type RemotePrintResult = "printing" | "not-found" | "no-answer" | "offline";

export const REMOTE_PRINT_TIMEOUT_MS = 6000;

/**
 * `window.print()` no devuelve el control hasta que se cierra la ventana de
 * imprimir. En impresión directa vuelve enseguida; si tardó más que esto,
 * Chrome estuvo esperando un clic y las comandas siguientes se atrasaron.
 */
export const PRINT_DIALOG_MS = 8000;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function isPrintRequest(payload: unknown): payload is { id: string; ticketId: string } {
  if (!payload || typeof payload !== "object") return false;
  const { id, ticketId } = payload as Record<string, unknown>;
  return typeof id === "string" && UUID.test(id) && typeof ticketId === "string" && UUID.test(ticketId);
}

export const REMOTE_PRINT_MESSAGES: Record<RemotePrintResult, { title: string; description?: string }> = {
  printing: { title: "Imprimiendo en la computadora de caja" },
  "not-found": { title: "La computadora de caja no encontró esa comanda" },
  "no-answer": {
    title: "La computadora de caja no respondió",
    description: "Revisa que esté encendida, con el sistema abierto y sin una ventana de imprimir esperando.",
  },
  offline: { title: "Sin conexión", description: "Revisa el internet del celular e intenta de nuevo." },
};
