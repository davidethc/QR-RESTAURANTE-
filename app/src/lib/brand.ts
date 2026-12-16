/**
 * Nombre que ve el personal: login, PIN, pestaña del navegador y archivos
 * exportados. En un servidor propio es el del restaurante; se fija al
 * compilar con `NEXT_PUBLIC_APP_NAME`.
 */
export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME?.trim() || "Monky";

export function initialOf(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || "?";
}

/**
 * A dónde lleva la raíz del dominio (`HOME_PATH`, en tiempo de ejecución).
 * En el servidor de un restaurante va al panel (`/today?entrada=1`: login o
 * la pantalla de cada rol); sin configurar, a la carta de la demo.
 */
export function homePath(value: string | undefined = process.env.HOME_PATH): string {
  const path = value?.trim();
  return path && path.startsWith("/") && !path.startsWith("//") ? path : "/r/omm-siri";
}
