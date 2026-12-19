"use client";

import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import type { BuilderTarget } from "./order-builder";

// Como en "Nuevo pedido": la carta se descarga al abrirla, no con la pantalla.
const OrderBuilder = dynamic(() => import("./order-builder").then((m) => m.OrderBuilder), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center" role="status">
      <Loader2 className="size-8 animate-spin text-muted-foreground" aria-hidden />
      <span className="sr-only">Abriendo la carta…</span>
    </div>
  ),
});

/**
 * La carta a pantalla completa sobre una cuenta que ya existe (`target`).
 *
 * Va en un diálogo propio porque el cobro a veces ya está dentro de una hoja
 * (Pedidos, Mesas, teléfono) y esa hoja retiene el foco.
 */
export function BuilderDialog({ target, onClose }: { target: BuilderTarget; onClose: () => void }) {
  return (
    <DialogPrimitive.Root open>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          data-caja
          aria-describedby={undefined}
          className="fixed inset-0 z-50 bg-background outline-none"
          // Escape lo maneja el constructor: pregunta antes de perder lo elegido.
          onEscapeKeyDown={(e) => e.preventDefault()}
        >
          <DialogPrimitive.Title className="sr-only">{target.title}</DialogPrimitive.Title>
          <OrderBuilder target={target} onClose={onClose} />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
