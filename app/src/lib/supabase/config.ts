/**
 * Dónde encuentra el SERVIDOR de la app a Supabase.
 *
 * En Vercel, servidor y navegador usan la misma URL pública. En un servidor
 * propio (Docker), Supabase corre en la misma máquina: con
 * `SUPABASE_INTERNAL_URL` (p. ej. `http://supabase-envoy:8000`) cada consulta
 * del servidor va directo por la red interna, en vez de salir a internet y
 * volver por el túnel. Pasa de ~25–80 ms a ~3 ms por consulta, y una pantalla
 * del panel hace varias. El navegador sigue usando la URL pública.
 */
export function serverSupabaseUrl(): string {
  return process.env.SUPABASE_INTERNAL_URL || process.env.NEXT_PUBLIC_SUPABASE_URL!;
}

/**
 * Nombre de la cookie de sesión. supabase-js lo deriva de la URL
 * (`sb-<primer tramo del host>-auth-token`): con la URL interna saldría otro
 * nombre y nadie tendría sesión. Se fija con el de la URL pública, que es el
 * que usa el navegador.
 */
export function authCookieName(): string {
  return `sb-${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split(".")[0]}-auth-token`;
}

/** `cookieOptions` de los clientes con sesión del servidor: solo hace falta con URL interna. */
export function serverCookieOptions(): { name: string } | undefined {
  return process.env.SUPABASE_INTERNAL_URL ? { name: authCookieName() } : undefined;
}

/**
 * URL pública de un archivo de Storage, para guardar en la base y mostrar en
 * el navegador. No se usa `getPublicUrl` del cliente del servidor: con la URL
 * interna devolvería una dirección que el navegador no puede abrir.
 */
export function publicStorageUrl(bucket: string, path: string): string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/+$/, "");
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return `${base}/storage/v1/object/public/${bucket}/${encoded}`;
}
