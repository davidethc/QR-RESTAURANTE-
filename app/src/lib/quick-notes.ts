/** Notas que el mesero repite todo el día: un toque las agrega a la comanda. */
export const QUICK_NOTES = ["Sin sal", "Poca sal", "Sin cebolla", "Sin ají", "Bien cocido", "Para llevar"] as const;

function parts(note: string): string[] {
  return note
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
}

export function hasQuickNote(note: string, quick: string): boolean {
  return parts(note).some((p) => p.toLowerCase() === quick.toLowerCase());
}

/** Agrega la nota rápida o la quita si ya estaba; respeta lo escrito a mano. */
export function toggleQuickNote(note: string, quick: string): string {
  const current = parts(note);
  const next = hasQuickNote(note, quick)
    ? current.filter((p) => p.toLowerCase() !== quick.toLowerCase())
    : [...current, quick];
  return next.join(", ");
}
