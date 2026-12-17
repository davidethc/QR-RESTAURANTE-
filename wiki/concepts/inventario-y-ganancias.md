---
title: "Inventario y Ganancias"
type: "concept"
created: "2026-12-17"
updated: "2026-12-17"
sources: ["app/supabase/migrations/20261217120000_inventario.sql", "app/supabase/migrations/20261217130000_gastos_y_ganancias.sql"]
tags: ["inventario", "recetas", "compras", "proveedores", "gastos", "ganancias"]
aliases: ["inventario-y-ganancias"]
---

# Inventario y Ganancias

Cómo lleva el sistema los insumos de un restaurante: se compran ingredientes, se venden platos y la receta une las dos cosas. Reemplaza el módulo 3 de [[Diseño: Cobro y Caja, Reportes, Inventario y Costos]], que no se llegó a construir.

## Decisiones

- **Flujo de restaurante, no de tienda**: insumo → receta → plato. Las bebidas cerradas van 1 a 1.
- **Solo lo caro o lo que se acaba** (carnes, mariscos, bebidas). El arroz, el aceite o la sal se anotan como gasto "Mercado y abarrotes".
- **Sin módulo de mermas**: lo que falta sale en el conteo.
- **Se descuenta cuando el pedido llega a cocina**, no al entregarlo, y vuelve si se cancela. El diseño de septiembre decía al entregar.
- **Nunca frena una venta**: si el descuento falla, el pedido sigue y queda `STOCK_SYNC_FAILED` en `audit_logs`.
- **Agotado automático**: cuando un insumo no alcanza para una porción, el plato sale agotado; vuelve al registrar la compra. Si una persona lo marca como disponible, se respeta.
- **Costo promedio ponderado**; cada línea vendida guarda el costo de ese momento (`order_items.unit_cost`).
- **Solo OWNER y ADMIN** ven y mueven el inventario. Quien maneja la caja puede registrar un gasto en efectivo.

## Pantallas

Una sola opción del menú, **Inventario**, con pestañas:

| Pestaña | Para qué |
|---|---|
| Stock | Cuánto hay, cuánto cuesta, cuánto dura y qué falta comprar |
| Compras | Registrar en 4 pasos, lo que se debe y anular |
| Recetas | Qué gasta cada plato, cuánto cuesta y cuánto deja |
| Conteo | Contar a ciegas en 3 pasos y ver la diferencia |
| Proveedores | A quién se le compra y cuánto se le debe |
| Agotados | Lo que antes era "Disponibilidad" (`/availability`) |

La primera vez hay un arranque guiado de 4 pasos (insumos, cuánto hay, recetas, activar). Lee la carta y propone insumos y recetas; no deja avanzar si falta algo y guarda en cada paso. **Nada descuenta hasta activarlo.**

**Ventas → Ganancias**: vendido − costo de la comida ± diferencia del conteo − gastos. Las compras no se restan aparte: entran por el costo.

**Hoy** avisa lo que queda poco. **Caja → Sacar → Gasto** pide en qué se gastó.

## Base de datos

- Tablas: `inventory_settings`, `ingredients`, `recipes`, `recipe_items`, `suppliers`, `purchases`, `purchase_items`, `inventory_counts`, `inventory_count_items`, `stock_movements`, `expenses`. Lectura por RLS solo para administradores; se escribe únicamente por RPC.
- `stock_movements` es el libro: la suma de movimientos de un insumo es su stock.
- El descuento corre al final de la transacción del pedido (triggers diferidos en `orders` y `order_items`).
- Orden de candados: caja primero, inventario al final.
- El conteo aplica *contado − lo que había al escribirlo*, así una venta hecha mientras se cuenta no se pierde.
- Compras, conteos y gastos llevan clave de idempotencia.

## Véase También
- [[Diseño: Cobro y Caja, Reportes, Inventario y Costos]]
- [[Panel del Admin]]
- [[Reglas de Negocio MVP]]
