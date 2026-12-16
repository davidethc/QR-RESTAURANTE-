import { redirect } from "next/navigation";
import { connection } from "next/server";
import { homePath } from "@/lib/brand";

// Fuera del alcance de esta optimización: solo la ruta del comensal
// (/r/[slug]/[mesa]) se migró a navegación instantánea. `instant = false`
// marca este segmento como "puede bloquear" y silencia su validación,
// sin cambiar cómo renderiza. Quitar esta línea al migrar el panel.
export const instant = false;

/**
 * Sin landing page propia: la raíz lleva a `HOME_PATH`. En el servidor de
 * un restaurante, al panel; sin configurar, a la carta de la demo en modo
 * carta (solo WhatsApp). Nunca a una mesa: eso dejaba a cualquiera que
 * abriera el dominio pidiendo a cocina desde donde estuviera.
 */
export default async function Home() {
  await connection();
  redirect(homePath());
}
