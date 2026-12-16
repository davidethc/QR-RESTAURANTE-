import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getMyRestaurant } from "@/lib/queries/staff";
import {
  classifyMyRestaurantError,
  type MyRestaurantFailure,
} from "@/lib/my-restaurant-error";
import type { MyRestaurant } from "@/types/staff";
import { DashboardLoadError } from "./_components/dashboard-load-error";
import { DashboardNav } from "./_components/dashboard-nav";
import { DashboardNotifier } from "@/components/shared/dashboard-notifier";
import { StaffLiveProvider } from "./_components/staff-live-provider";
import { ChargeSheetProvider } from "./cash/_components/charge-sheet-host";
import { ComandaPrinter } from "@/components/print/comanda-printer";
import { isManager } from "@/lib/permissions";

// Fuera del alcance de esta optimización: solo la ruta del comensal
// (/r/[slug]/[mesa]) se migró a navegación instantánea. `instant = false`
// marca este segmento como "puede bloquear" y silencia su validación,
// sin cambiar cómo renderiza. Quitar esta línea al migrar el panel.
export const instant = false;

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // `await cookies()` dentro de `createClient()` ya debería bastar para
  // marcar este render como dinámico, pero `@supabase/ssr` carga la sesión
  // en un tick posterior (un timer interno de `@supabase/auth-js`), fuera
  // de la cadena síncrona que Cache Components rastrea. Ese `Date.now()`
  // diferido, sin `connection()` antes, dispara "Next.js encountered the
  // unstable value Date.now() while prerendering" en TODAS las rutas del
  // panel (comparten este layout) — y con eso, cualquier navegación del
  // lado cliente que pase por él puede quedarse con una versión vieja en
  // vez de la data fresca. `connection()` fuerza el punto dinámico antes
  // de que la sesión se cargue, así ese Date.now() ya no compite con el
  // prerender.
  await connection();

  // Solo se manda a /login cuando de verdad no hay a quién mostrarle el
  // panel (sin sesión, o sin restaurante / desactivado). Un fallo pasajero
  // de la base o de la red muestra un error recuperable: antes cualquier
  // error sacaba al personal a /login a mitad de servicio.
  let session: MyRestaurant | null = null;
  let failure: MyRestaurantFailure | null = null;
  try {
    session = await getMyRestaurant();
  } catch (error) {
    failure = classifyMyRestaurantError(error);
    if (failure === "transient") console.error("[DashboardLayout] getMyRestaurant", error);
  }

  if (failure === "unauthenticated") redirect("/login?motivo=sesion");
  if (failure === "no-restaurant") redirect("/login?motivo=sin-restaurante");
  if (!session) return <DashboardLoadError />;

  // El permiso por ruta lo aplica cada página (`requireRouteAccess` o su
  // propio chequeo), nunca este layout: un `redirect()` aquí hacia otra
  // pantalla del panel se queda guardado en el layout que el navegador
  // reutiliza, y cada navegación lo vuelve a lanzar (bucle de peticiones
  // _rsc con la pantalla en blanco). Toda página nueva debe protegerse sola.

  return (
    // Una sola familia tipográfica en el panel (Figtree, la de `--font-sans`):
    // `font-display` (Bricolage) es para la carta del comensal, así que aquí
    // se apunta a la misma familia y el panel no descarga ni mezcla otra.
    <div
      data-theme="admin"
      className="min-h-full md:pl-16 xl:pl-60 print:pl-0"
      style={{ "--font-display": "var(--font-sans)" } as React.CSSProperties}
    >
      <StaffLiveProvider restaurantId={session.restaurant.id} role={session.role}>
        <DashboardNotifier role={session.role} />
        <DashboardNav session={session} />
        <ComandaPrinter restaurantId={session.restaurant.id} enabled={isManager(session)}>
          <ChargeSheetProvider role={session.role}>
            <div id="contenido" tabIndex={-1} className="outline-none">
              {children}
            </div>
          </ChargeSheetProvider>
        </ComandaPrinter>
      </StaffLiveProvider>
    </div>
  );
}
