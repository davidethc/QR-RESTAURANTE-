/** "María José Pérez" → "MP"; "Comercial S.A." → "CS". */
export function customerInitials(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  const last = words.length >= 3 ? words[words.length - 2] : words[words.length - 1];
  return (words[0][0] + last[0]).toUpperCase();
}

/** "16 dic" (o "16 dic 2025" si no es de este año), en la hora del local. */
export function formatShortDate(iso: string, timeZone: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const sameYear =
    new Intl.DateTimeFormat("en", { timeZone, year: "numeric" }).format(date) ===
    new Intl.DateTimeFormat("en", { timeZone, year: "numeric" }).format(now);
  return new Intl.DateTimeFormat("es-EC", {
    timeZone,
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  })
    .format(date)
    .replace(".", "");
}

/** "13:44" en la hora del local. */
export function formatClock(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("es-EC", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
}
