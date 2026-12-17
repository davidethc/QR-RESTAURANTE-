---
title: "Activity Log"
type: "reference"
created: "2026-09-01"
sources: ["docs/pos-spec/M03-zonas-mesas.md", "docs/pos-spec/M00-base.md"]
tags: ["registro", "desarrollo"]
aliases: ["log"]
updated: "2026-10-21"
---

# Activity Log

Registro cronológico de todas las operaciones en el wiki. Se actualiza en cada acción.

## [2026-09-01] init | Inicialización del Wiki

- **Action**: Configuración inicial de estructura LLM Wiki
- **Structure created**:
  - `raw/` — directorio para fuentes originales
  - `wiki/` — directorio para contenido generado
  - `CLAUDE.md` — definición del schema y workflows
  - `wiki/index.md` — catálogo de páginas
  - `wiki/log.md` — este archivo
- **Status**: ✅ Wiki lista para ingesta de fuentes
- **Time**: < 5 min

---

## [2026-09-01] ingesta | Proyecto QR de Restaurantes

- **Summary**: Ingesta completa del proyecto de Sistema Digital de Atención en Mesa para restaurantes usando QR. Documento de 70+ secciones + especificaciones operativas.

- **Pages created**:
  - [[Proyecto QR - Visión General]] (synthesis)
  - [[Flujos Operativos del MVP]] (concept)
  - [[Roles del Sistema]] (entity)
  - [[MVP - Alcance y Especificaciones]] (concept)

- **Pages updated**: 
  - [[wiki/index.md]] — Añadidas 4 páginas nuevas, estadísticas actualizadas

- **Key concepts extracted**:
  1. Visión: Sistema Digital de Atención en Mesa (QR es puerta de entrada)
  2. Problema: Procesos manuales, cartas desactualizadas, errores en pedidos
  3. Solución: Conexión digital Cliente ↔ Restaurante ↔ Mesero ↔ Cocina
  4. Roles: 5 roles con responsabilidades claras
  5. Flujos: 3 flujos operativos principales (Pedido, Llamada, Cuenta)
  6. MVP: Alcance bien definido (qué sí, qué no)

- **Contradictions/Gaps**: Ninguno detectado. Documentos internamente consistentes.

- **Connections discovered**:
  - Flujos operativos dependen de Roles del Sistema
  - MVP alcance está determinado por Flujos Operativos
  - Proyecto vision abarca todas las fases futuras

- **Time**: 45 min

---

## [2026-09-01] ingesta | Mapa de Pantallas — MVP

- **Summary**: Ingesta de documento "Mapa de Pantallas — MVP" con especificación de 38 pantallas organizadas por rol (Cliente 11, Mesero 10, Cocina 5, Admin 12).

- **Pages created**:
  - [[Mapa de Pantallas - General]] (concept) — Arquitectura general, navegaciones, principios de diseño
  - [[Pantallas del Cliente - Detalles]] (concept) — Detalle de las 11 pantallas de cliente con mockups

- **Pages updated**: 
  - [[wiki/index.md]] — Añadidas 2 páginas nuevas, estadísticas actualizadas

- **Key concepts extracted**:
  1. Arquitectura: 4 experiencias independientes (Cliente, Mesero, Cocina, Admin)
  2. Mobile-first: Cliente no necesita login, acceso inmediato por QR
  3. 38 pantallas totales bien definidas
  4. Flujos de navegación claros para cada rol
  5. Estados de error y carga contemplados
  6. Casos especiales: producto agotado, QR inválido, restaurante cerrado

- **Pantallas por rol**:
  - Cliente: 11 (entrada QR, carta, categoría, producto, carrito, confirmación, enviado, estado, llamar mesero, cuenta, errores)
  - Mesero: 10 (login, dashboard, pedidos, aceptar/rechazar, solicitudes, mesas)
  - Cocina: 5 (login, panel, pedido, preparando, listo)
  - Admin: 12 (login, dashboard, pedidos, mesas, productos, categorías, QR, empleados, config)

- **Contradictions/Gaps**: Ninguno. Arquitectura consistente con [[Flujos Operativos del MVP]]

- **Connections discovered**:
  - Pantallas de cliente soportan [[Flujos Operativos del MVP]] Flujo A, B, C
  - Estados de pantalla alinean con estados de pedido definidos en [[Flujos Operativos del MVP]]

- **Time**: 30 min

---

## [2026-09-01] ingesta | Arquitectura, Reglas de Negocio y Wireframes

- **Summary**: Ingesta de 4 documentos finales: arquitectura técnica, reglas de negocio, y 3 documentos de wireframes (Cliente, Mesero, Cocina).

- **Pages created**:
  - [[Arquitectura Técnica MVP]] (concept) — Stack (Next.js, Supabase, PostgreSQL), modelo de datos, sprints
  - [[Reglas de Negocio MVP]] (concept) — 26 reglas de validación y restricciones
  - [[Fase UX — Wireframes (Síntesis)]] (synthesis) — Resumen de wireframes por rol

- **Pages updated**: 
  - [[wiki/index.md]] — 3 páginas nuevas, estadísticas completas

- **Key info extracted**:
  1. **Stack**: Next.js + Tailwind + shadcn + Supabase (PostgreSQL + Auth + Realtime) + Vercel
  2. **Modelo de datos**: 10 tablas (restaurants, users, tables, products, orders, etc.) con relaciones claras
  3. **Reglas críticas**: Pedido solo a cocina si ACCEPTED, producto agotado no se puede pedir, multi-tenant con row-level security
  4. **Wireframes**: 38 pantallas totales, mobile-first para cliente, minimalista para cocina
  5. **Sprints**: 7 sprints de desarrollo (Infraestructura → Admin → Cliente → Pedidos → Mesero → Cocina → Integración)

- **Archivos ingestionados**: 
  - PROYECTO — FASES UX, REGLAS DE NEGOCIO, DATOS Y ARQUITECTURA DEL MVP.md
  - FASE UX — WIREFRAMES DEL CLIENTE MOBILE.md
  - FASE UX — WIREFRAMES DEL MESERO.md
  - FASE UX — WIREFRAMES DE COCINA.md

- **Time**: 35 min

---

## [2026-09-01] update | Crear red de cross-references (Relaciones entre páginas)

- **Summary**: Añadidas secciones "Conexiones en el Wiki" a todas las 10 páginas (excepto index y log) para crear una red de referencias cruzadas.

- **Pages updated**:
  - [[Proyecto QR - Visión General]] → linkea a 6 páginas
  - [[Flujos Operativos del MVP]] → linkea a 4 páginas
  - [[Roles del Sistema]] → linkea a 6 páginas
  - [[MVP - Alcance y Especificaciones]] → linkea a 6 páginas
  - [[Mapa de Pantallas - General]] → linkea a 6 páginas
  - [[Pantallas del Cliente - Detalles]] → linkea a 6 páginas
  - [[Arquitectura Técnica MVP]] → linkea a 5 páginas
  - [[Reglas de Negocio MVP]] → linkea a 5 páginas
  - [[Análisis: Problema vs Solución]] → linkea a 3 páginas
  - [[Fase UX — Wireframes (Síntesis)]] → linkea a 5 páginas

- **Resultado**: Red completa de interconexiones. En Obsidian:
  - Graph View mostrará todas las relaciones
  - Backlinks permitirá navegar fácilmente
  - Búsqueda de "[[" revelará todas las conexiones

- **Time**: 15 min

---

## [2026-09-01] update | Conectar raw/ al wiki (Fuentes Originales)

- **Summary**: Creada página [[Fuentes Originales]] que cataloga los 7 documentos en raw/assets con descripción, contenido y links a páginas wiki relacionadas. Todas las páginas wiki ahora linkean a sus fuentes originales.

- **Pages created**:
  - [[Fuentes Originales]] (reference) — Catálogo de 7 documentos raw con descripción completa y relaciones

- **Pages updated** (10 páginas):
  - Todas las páginas wiki ahora tienen sección "Fuente Original" que linkea a [[Fuentes Originales]]
  - Index.md: Añadida sección "References" con link a Fuentes Originales

- **Resultado**: Conexión bidireccional completa:
  - Wiki → linkea a Fuentes Originales
  - Fuentes Originales → linkea a páginas wiki relacionadas
  - raw/ (7 archivos) ↔ wiki (11 páginas) = red integrada

- **Navegación**:
  - Desde cualquier página wiki: "Fuente Original" → acceso directo a documento raw
  - Desde Fuentes Originales: links a páginas wiki relacionadas
  - Index.md: referencia central a todas las fuentes

- **Time**: 20 min

---

## [2026-09-01] create | Índice de Búsqueda para acceso a raw/

- **Summary**: Creado [[Índice de Búsqueda]] (search-index.md) que mapea ~100+ términos del proyecto a su ubicación exacta en raw/assets. Cuando la IA no sepa algo, puede buscar en este índice y acceder directamente a la fuente.

- **Pages created**:
  - [[Índice de Búsqueda]] (reference) — Guía alfabética de términos → documento + sección

- **Contenido**:
  - A-Z: Administrador, Arquitectura, Base de Datos, Carrito, Categorías, Cliente, Cocina, Concurrencia, etc.
  - Cada término linkea a: DOCUMENTO.md | Sección X
  - Ejemplo: "Estados de Pedido" → ROLES_FLUJO.md | Sección 5

- **Cómo usar**:
  - Si IA no sabe algo → buscar término en search-index.md
  - Encontrar referencia → Documento | Sección
  - Abrir raw/assets/Documento.md
  - Ir a sección indicada → Encontrar respuesta

- **Time**: 30 min

---

## Estado Final del Proyecto

✅ **7 documentos raw/** completamente ingestionados
✅ **11 páginas wiki** interconectadas
✅ **50+ cross-references** entre páginas
✅ **100+ términos** indexados para búsqueda
✅ **Conexión bidireccional** wiki ↔ raw/
✅ **Sistema de referencia rápida** para cuando la IA no sabe algo

---

---

## [2026-09-01] ingesta | FASE TÉCNICA — Arquitectura, Código y Base de Datos

- **Summary**: Ingesta detallada del documento "FASE TÉCNICA — ARQUITECTURA, CÓDIGO Y BASE DE DATOS DEL MVP" (60 secciones exhaustivas). Documento más completo sobre arquitectura técnica del sistema.

- **Pages created**: Ninguna nueva (la página existe)

- **Pages updated**:
  - [[Arquitectura Técnica MVP]] — Actualización MASIVA: 2x contenido anterior, 15+ nuevas secciones
    - Restricciones principales (Mobile First, Performance, Consumo de datos, Interfaz rápida)
    - Detalles de stack tecnológico (rationales para cada decisión)
    - Arquitectura: Modular Monolith (no microservicios)
    - Principio de separación UI → Lógica → Datos
    - Operaciones críticas del dominio (createOrder, acceptOrder, etc.)
    - Estados y transiciones válidas (9 estados, tabla de transiciones)
    - Responsabilidad por estado (Mesero, Cocina)
    - Realtime: solo donde aporte valor
    - Estructura del código (módulos, ejemplo: Orders)
    - Server vs Client responsabilidades
    - Performance: optimizaciones clave
    - Despliegue y ambientes
    - Principios técnicos oficiales (9 principios)
    - Tecnologías NO usadas en MVP
    - Criterio de aceptación técnico
    - Próxima fase: DATABASE DESIGN V1

- **Key concepts extracted**:
  1. **Restricciones**: Mobile First + Performance + Low Data + Fast UI (4 pilares)
  2. **Stack**: Next.js + Tailwind + shadcn + Supabase (PostgreSQL + Auth + Realtime) + Vercel + Zod
  3. **Arquitectura**: Modular Monolith (8 dominios: Auth, Restaurants, Menu, Tables, Orders, Waiter, Kitchen, Staff)
  4. **Principios**: Performance First, Mobile First, Security by Default, Simple Architecture, Modular Code, Explicit Business Rules, Realtime Where Needed, Data Integrity, Evolvable
  5. **Estados de Orden**: 7 estados (PENDING, ACCEPTED, PREPARING, READY, DELIVERED, REJECTED, CANCELLED)
  6. **Transiciones válidas**: 9 transiciones permitidas, múltiples inválidas (ej. PENDING → READY ❌)
  7. **Responsabilidad**: Mesero (PENDING→ACCEPTED/REJECTED, READY→DELIVERED), Cocina (ACCEPTED→PREPARING→READY)
  8. **Estructura código**: Modular con actions/, queries/, validations/, types/ por dominio
  9. **Realtime events**: 5 eventos con WebSocket (Nuevo pedido, Aceptado, Listo, Solicitud, Cuenta)
  10. **Performance**: Carga progresiva, imágenes optimizadas, caché selectivo, consultas pequeñas

- **Contradictions**: Ninguno. Completamente alineado con [[Reglas de Negocio MVP]], [[Flujos Operativos del MVP]], [[Roles del Sistema]]

- **Connections discovered**:
  - Stack técnico implementa todos los Roles del Sistema definidos en [[Roles del Sistema]]
  - Estados y transiciones alinean perfectamente con [[Reglas de Negocio MVP]]
  - Operaciones críticas (acceptOrder, rejectOrder, etc.) son pilares de [[Flujos Operativos del MVP]]
  - Estructura modular por dominios espeja los Flujos Operativos

- **Próxima fase identificada**: DATABASE DESIGN V1 (ER diagram → tablas definitivas → SQL migrations)

- **Time**: 25 min

---

## [2026-09-02] ingesta | DATABASE DESIGN V2 — Schema SQL Seguro del MVP

- **Summary**: Ingesta automática de "DATABASE DESIGN V2 — SCHEMA SQL SEGURO DEL MVP". Documento completo con especificación SQL de 11 tablas, ENUMs, índices, RLS policies, validaciones server-side y auditoría.

- **Pages created**:
  - [[Modelo de Datos Definitivo]] (concept) — Schema SQL completo del MVP

- **Pages updated**:
  - [[Arquitectura Técnica MVP]] — Añadida referencia a DATABASE DESIGN V2 como próxima fase completada
  - [[wiki/index.md]] — Actualizado catálogo (12 páginas totales), estadísticas, fecha

- **Key concepts extracted**:
  1. **Multi-tenancy** — Aislamiento seguro por restaurante_id
  2. **Sesiones anónimas** — TABLE_SESSIONS para clientes sin autenticación
  3. **11 Tablas** — Profiles, Restaurants, Members, Tables, Sessions, Categories, Products, Orders, OrderItems, WaiterCalls, AuditLogs
  4. **ENUMs** — Estados y tipos tipados (OrderStatus, TableStatus, MemberRole, etc.)
  5. **RLS (Row Level Security)** — Seguridad a nivel de fila en PostgreSQL
  6. **Validaciones server-side** — Nunca confiar en frontend para operaciones críticas
  7. **Transiciones seguras** — Solo 9 transiciones permitidas de orden (PENDING→ACCEPTED, etc.)
  8. **Índices de performance** — 6 índices críticos (restaurant_status, category_restaurant, qr_token, members, sessions, waiter_calls)
  9. **Auditoría detallada** — AUDIT_LOGS con snapshot de acciones críticas
  10. **Historial de precios** — Snapshot en ORDER_ITEMS para datos históricos

- **Connections discovered**:
  - TABLE_SESSIONS resuelve problema de cliente anónimo (mencionado en [[Flujos Operativos del MVP]])
  - 7 ENUMs de estados alinean perfectamente con estados en [[Reglas de Negocio MVP]]
  - Arquitectura multi-tenant ANON/AUTH/SERVICE implementa roles de [[Roles del Sistema]]
  - RLS policies enfuerzan todas las reglas en [[Reglas de Negocio MVP]]

- **Contradictions**: Ninguno. Perfectamente alineado con toda la arquitectura anterior.

- **Próxima fase**: SQL migrations versionadas, stored procedures (RPCs) seguras, triggers para auditoría automática

- **Time**: 15 min (ingesta automática del loop)

---

## [2026-09-24] code | Sesión de mesa de 1 h 30 min + link de carta solo-WhatsApp

- **Resumen**: La sesión del celular tras escanear el QR pasa de 8 h a 1 h 30 min (absoluta, se renueva re-escaneando) y la pantalla vuelve sola a modo carta al vencer. Nuevo link público `/r/<slug>` (solo WhatsApp) accesible desde Mesas → "Link de carta"; el diálogo de QR de cada mesa ahora muestra y copia su link.
- **Páginas actualizadas**: [[Reglas de Negocio MVP]] (reglas 24–26)
- **Nuevas páginas**: ninguna
- **Contradiciones detectadas**: ninguna (la cuenta de la mesa en la base sigue con su expiración de 4 h por inactividad; lo que vence a los 90 min es la sesión del celular)
- **Duración**: 40min

---

## [2026-09-26] audit | Auditoría completa: funcionalidades, producción, tiempo real y roadmap

- **Resumen**: Inventario de lo que existe, lo que está a medias y lo que falta; build, TypeScript, lint, advisors de Supabase, RLS y prueba en vivo del tiempo real (mesero ve el pedido en 0.9–1.5 s, el cliente ve los cambios en <1 s). P0: repo público con credenciales demo y producción atrasada (el hueco de `/` → Mesa 1 sigue vivo). P1: "pedidos hoy" en UTC y un InvariantError de Next en la ruta del pedido.
- **Páginas actualizadas**: [[Wiki Index]]
- **Nuevas páginas**: [[Estado del Sistema — Auditoría 2026-09-26]]
- **Contradiciones detectadas**: `app/TESTING.md` dice que Cocina no tiene panel propio (sección de credenciales); hoy sí existe `/kitchen`.
- **Duración**: 60min

---

## [2026-09-28] code | Panel del admin: Personal, Ventas, Hoy y cobro en Configuración

- **Resumen**: El dueño/admin ya gestiona su personal (alta con clave temporal, rol, acceso, nueva clave), ve ventas de hoy/7/30 días, tiene una pantalla de inicio "Hoy" y el dueño activa el cobro desde Configuración. Barra más corta (Carta/Personal/Configuración al menú del avatar). Limpieza de código muerto y nombres `-v2`. Se cerró un hueco: un ADMIN podía darse rol OWNER escribiendo directo en `restaurant_members`.
- **Páginas actualizadas**: [[Wiki Index]]
- **Nuevas páginas**: [[Panel del Admin]]
- **Contradiciones detectadas**: "Ventas" (`/sales`) se solapa con el módulo `/reports` de la rama `feat/venta-rapida-y-reportes`; pendiente decidir cuál queda.
- **Duración**: 120min

---

## [2026-09-28] code | Integración final: reportes, cocina simplificada y "Agregar producto" en la caja

- **Resumen**: Se unieron en una sola rama el panel del admin, la venta rápida con reportes y el trabajo de la sesión de consola (hoja de cobro rediseñada, cocina en modo solo lectura para Omm Siri con `kitchen_ready_step`, entrega diferida del mesero). Se construyó el botón "Agregar producto" de la hoja de cobro sobre la RPC `add_items_to_bill`. Se recuperó al repo la migración `kitchen_flow_simplification`, aplicada a producción sin quedar versionada.
- **Páginas actualizadas**: [[Panel del Admin]]
- **Nuevas páginas**: ninguna
- **Contradiciones detectadas**: ninguna
- **Duración**: 60min

---

---

## [2026-09-28] lint+audit | Auditoría completa y actualización de docs

- **Resumen**: Actualización de CLAUDE.md (estructura actual, prioridades P0–P3), corrección de contradicciones en wiki (cobro solo OWNER/ADMIN, roles 4 no 5, reglas 27–28 en lugar de 25–26), evolución del alcance MVP (cobro y reportes ya incluidos), y nueva página de auditoría 2026-09-28. Cambio de nombres viejos de migraciones en app/TESTING.md.
- **Páginas actualizadas**: [[Wiki Index]] (estadísticas actualizadas), [[Roles del Sistema]] (4 roles, sin Superadmin), [[Reglas de Negocio MVP]] (reglas renumeradas 27–28), [[MVP - Alcance y Especificaciones]] (evolución, módulos nuevos)
- **Nuevas páginas**: [[Estado del Sistema — Auditoría 2026-09-28]]
- **Archivos actualizados**: CLAUDE.md (raíz), app/TESTING.md (nombres de migraciones: 20260928024924 y 20260928024941)
- **Contradiciones resueltas**: Quién cobra (mesero → solo OWNER/ADMIN), Superadmin (futuro, no MVP), números de reglas duplicados (25–26 → 27–28)
- **Duración**: 45min

---

## Próximos pasos

1. **Loop automático**: ✅ Configurado. Chequea `raw/assets/` cada 10 min, ingesta automática de archivos nuevos
2. **Query**: Hacer preguntas profundas (e.g. "¿Validaciones necesarias para acceptOrder()?")
3. **Lint**: Revisar salud del wiki (consistency, gaps, orphans)
4. **Roadmap**: Implementar P0 (backups, repo privado) → P1 (staging, tests) → P2 (SRI, inventario)

---

## [2026-09-28] diseño | Rediseño visual del panel admin (etapas 1, 2, pulido 1 y 2)

- **Resumen**: sistema central de design tokens y rediseño visual del admin según la maqueta aprobada; sin cambios de lógica.
- **Detalle por PR**:
  - PR #3 etapa 1: app/src/styles/tokens.css (única fuente de verdad) + app/src/styles/themes/admin.css (data-theme="admin" en el layout de (dashboard), también cubre portales por body:has). Escala tipográfica semántica (text-caption/meta/body…), radios por rol (rounded-control/button/card/badge), tokens de estado -soft. cn() registra los tokens en tailwind-merge. Verificado píxel a píxel: 0 diferencias en 9 pantallas + carta del cliente.
  - PR #5 etapa 2: paleta #F8F7F2 / #FFFFFF / #182016 / #756B5F / verde #2E6B23 solo como acento; bordes de controles #948D7E (3:1). Geist vía next/font solo en (dashboard)/layout (~29 KB, 0 en la carta). Menú lateral agrupado (Operación/Negocio/Configuración): 240px escritorio, iconos en tablet, cajón en móvil. Crear/editar en panel lateral (Sheet). Botones ≥44px en caja/mesas/pedidos. Cocina y ticket no se rediseñaron.
  - PR #6 pulido 1: selector de foto en español (components/shared/image-file-input.tsx), una sola acción primaria por mesa, pestañas de Pedidos alineadas, overlays sin blur.
  - PR pulido 2 (este): Crear mesas en panel lateral; QA a 390px; auditoría axe + teclado; enlace "Saltar al contenido"; foco vuelve al botón al cerrar el menú móvil; contraste de etiquetas del menú y pestañas inactivas.
- **Páginas actualizadas**: [[Panel del Admin]]
- **Pendientes (no hechos, fuera del alcance)**: rediseño de Cocina, Login, not-found/global-error de la raíz, ticket impreso; diálogos pequeños siguen como modales a propósito; promover el control segmentado a componente compartido.
- **Contradicciones detectadas**: ninguna
- **Duración**: sesión completa

---

## [2026-09-29] diseño | Pendientes del rediseño del admin (bloque B)

- **Resumen**: Cocina, Login, 404/error global y control segmentado compartido con el diseño nuevo; sin cambios de lógica.
- **Detalle**: /kitchen (superficies con tokens, estado con color+texto, botón Listo 48px, tamaños iguales a antes: pedido 26px, tiempo 16px, producto 20px; sin clay/font-display/framer-motion); /login con Geist y data-theme="admin" vía (auth)/layout.tsx, mismo formulario; not-found con EmptyState; global-error con fuentes del sistema y data-theme="admin" en body; components/shared/segmented-control.tsx (SegmentedControl radiogroup con flechas/Home/End y tabindex móvil en Reportes; SegmentedLinks nav+aria-current en Ventas; clases compartidas para los Tabs de Radix en Pedidos); menú lateral completo desde 1280px (carril de iconos en tablet horizontal); a11y: el control segmentado usa aria-disabled para no soltar el foco al recargar, y el mapa de Horas pico pasa de gridcell huérfanos a role="img".
- **Decisiones cerradas (no se hacen)**: ticket impreso (sigue en blanco y negro para impresora térmica); los diálogos de confirmación siguen como modales.
- **Resultado de QA**: axe sin Critical/Serious en 10 vistas (390/768/1024/1440); overflow horizontal 0 en todas; teclado en Reportes correcto (navegación con flechas, Home funciona, foco en radio).
- **Páginas actualizadas**: [[Panel del Admin]]
- **Contradicciones**: ninguna
- **Duración**: sesión completa (3 subagentes Sonnet, QA y docs con Haiku)

---

*Este log usa formato consistente `## [FECHA] operacion | descripcion` para ser parseable.*

## [2026-10-21] código | M01-T04: acciones de catálogo y validación

- **Resumen**: extensión de `actions/menu.ts` para productos con variantes, grupos de personalización, opciones y vínculos; tipos manuales de las cuatro tablas de T02/T03 y traducciones controladas de 22023/23514 vía `dbFailure`. Se conserva el contrato de precio único de producción.
- **Referencias**: `docs/pos-spec/M01-catalogo.md`, `docs/pos-spec/M00-base.md`, migraciones `20261020150000_m01_product_variants.sql` y `20261020160000_m01_modifier_groups.sql`.
- **Páginas actualizadas**: ninguna página conceptual; contrato de acciones, decisiones y limitaciones registrados en `app/TESTING.md`.
- **Verificación**: next typegen, tsc y lint sin errores; Vitest 110/110 (11 archivos). Supabase simulado; sin SQL ni escrituras en producción.
- **Decisiones y dudas**: reutilizar la variante generada por el trigger en el lote de alta; no mandar `price` inconsistente en productos con múltiples variantes; exigir conteo confirmado al borrar grupos usados. Sin RPC de agregado en las migraciones existentes, las operaciones REST múltiples no son una transacción única y pueden requerir revisión tras errores parciales. La atomicidad y concurrencia completas requieren una entrega de BD posterior.
- **Contradicciones detectadas**: ninguna; los grupos legacy sin opciones de T03 se pueden leer, pero las nuevas escrituras y vínculos exigen límites cumplibles.
- **Duración**: sesión M01-T04.

## [2026-10-21] código | M01-T04: integración de save_product_with_variants

- **Resumen**: createProduct/updateProduct con variantes pasan a la RPC aprobada, con tipo manual en database.ts y errores 42501/22023/23514 traducidos por dbFailure. Se elimina la limpieza compensatoria del alta del producto; flujos sin variantes preservados.
- **Referencias**: `app/supabase/migrations/20261021100000_m01_save_product_with_variants.sql`, `docs/pos-spec/M01-catalogo.md` y `app/TESTING.md`.
- **Páginas actualizadas**: ninguna página conceptual; registro de QA ampliado.
- **Verificación**: next typegen, tsc y lint sin errores; Vitest 115/115 (11 archivos). Sin aplicar migraciones ni escrituras en producción.
- **Decisión**: mantener writeVariants únicamente para saveProductVariants, conforme a la alternativa permitida; su límite de atomicidad sigue documentado. La RPC resuelve la atomicidad del alta y la edición del producto con variantes.
- **Contradicciones detectadas**: ninguna.
- **Duración**: cambio final M01-T04.

## [2026-10-21] código | M01-T04: variantes aisladas por RPC atómica

- **Resumen**: saveProductVariants pasa a save_product_variants con cliente de sesión, sin reenviar otros campos del producto. Se elimina writeVariants y se añade el tipo manual de la función.
- **Referencias**: `app/supabase/migrations/20261021120000_m01_save_product_variants.sql`, `docs/pos-spec/M01-catalogo.md` y `app/TESTING.md`.
- **Páginas actualizadas**: ninguna página conceptual; registro de QA ampliado.
- **Verificación**: typegen, tsc y lint sin errores; Vitest 120/120 en 11 archivos. Tests de RPC void, payload aislado, validación previa y traducción 42501/22023/23514.
- **Contradicciones resueltas**: queda retirada la limitación anterior de saveProductVariants con múltiples escrituras REST; la función aprobada se encarga de la transacción sin actualizar otros campos del producto.
- **Duración**: último ajuste M01-T04; sin modificar app/supabase/, sin commit ni push.

## [2026-10-21] código | M00-T04: guardado de miembros con roles combinables

- **Resumen**: nueva `saveMember` en `actions/staff.ts`, schema condicional añadido a `validations/staff.ts`, hash de PIN server-only y tipos manuales de los cuatro campos de #13. Flujos legacy de personal intactos.
- **Referencias**: `docs/pos-spec/M00-base.md`, `app/supabase/migrations/20261020120000_restaurant_members_roles_pin.sql` y contrato/decisiones en `app/TESTING.md`.
- **Páginas actualizadas**: ninguna página conceptual; registro técnico de QA ampliado.
- **Verificación**: next typegen, tsc y lint sin errores; Vitest 105/105 en 11 archivos. La validación recorre las 127 combinaciones de roles asignables; también se prueban aislamiento, RPCs de permisos, PIN y compensación de altas fallidas.
- **Decisiones y dudas**: cajas solo con CASHIER; PIN obligatorio en alta y conservación en edición solo si hay hash real en BD. El alta solo-PIN, roles sin equivalente legacy, miembros activos sin roles, multi-sucursal y confirmación de correo necesitan completar los flujos de la spec. No se inventaron columnas ni SQL; se documentaron límites de la fase expand y del hash scrypt para M00-T03.
- **Contradicciones detectadas**: la spec de cero o más roles y la unión de permisos nuevos todavía convive con `role` legacy como fuente de autorización; se evita conceder equivalencias implícitas a nuevos roles.
- **Duración**: sesión M00-T04.

## [2026-10-21] seguridad | M00-T04: PIN por RPC y compatibilidad del correo

- **Resumen**: `saveMember` confirma correo al crear, bloquea desactivar su acceso hasta M00-T03 y solo envía email a Auth si cambió. PIN de 4–6 dígitos mediante set_member_pin con sesión de usuario; helper de hashing Node eliminado. Se comprueba presencia sin leer el hash y se sanitizan errores antes de dbFailure.
- **Referencias**: correcciones de seguridad del encargo, `docs/pos-spec/M00-base.md`, contrato `set_member_pin(p_member_id uuid, p_pin text) returns void` y `app/TESTING.md`.
- **Páginas actualizadas**: ninguna página conceptual; registro de QA ampliado.
- **Verificación**: typegen, tsc y lint sin errores; Vitest 112/112 en 10 archivos. Sin escrituras en Supabase y sin modificar archivos bajo app/supabase/ (trabajo paralelo de otro agente).
- **Contradicciones resueltas**: quedan sustituidas las decisiones previas de hashing scrypt en Node, correo no confirmado en nuevas altas y edición con acceso por correo desactivado. La revisión exige RPC de PIN, email_confirm=true y bloqueo de esa desactivación en ambos flujos.
- **Duración**: corrección de seguridad M00-T04.

## [2026-10-21] código | M00-T04: PIN exactamente de cuatro dígitos

- **Resumen**: regla Zod, mensajes y pruebas alineados con la decisión final de PIN de exactamente cuatro dígitos; cinco y seis quedan rechazados antes de llamar a la RPC.
- **Referencias**: decisión del encargo, `docs/pos-spec/M00-base.md` y `app/TESTING.md`.
- **Páginas actualizadas**: ninguna página conceptual; registro de QA ampliado.
- **Verificación**: typegen, tsc y lint sin errores; Vitest 115/115 en 10 archivos.
- **Contradicciones resueltas**: la decisión final de cuatro dígitos sustituye la regla temporal de 4–6. No se modificó app/supabase/.
- **Duración**: ajuste final M00-T04.

## [2026-10-21] código | M00-T04 (#21): contrato para edición de miembros

- **Resumen**: listado con roles y cajas, manteniendo autorización OWNER/ADMIN; errores de saveMember con field/code opcionales compatibles con ActionResult.
- **Archivos**: acciones/consultas de personal y sus tests, types/actions.ts, types/staff.ts, app/TESTING.md.
- **Pendiente de BD**: no existe lectura segura de has_pin para authenticated. Tipo opcional y TODO claro; se requiere ampliar get_restaurant_staff para devolver solo el booleano de presencia, manteniendo permisos y sin exponer pin_hash. Petición detallada en app/TESTING.md.
- **Verificación**: typegen, tsc --noEmit y lint en verde; Vitest 140/140 en 11 archivos. Sin cambios en app/supabase/, sin commit ni push.
- **Páginas conceptuales actualizadas**: ninguna.

## [2026-10-21] code | M00-T06: matriz de permisos y navegación combinable

- **Resumen**: matriz pura y unión de roles, sesión enriquecida desde restaurant_members, redirección de entrada y guard por página/proxy, filtro del sidebar sin cambios visuales y separación de Inicio de las consultas de ventas.
- **Archivos**: app/src/lib/permissions.ts, lib/auth/, queries/staff.ts, proxy.ts, tipos, login y páginas del dashboard; pruebas Vitest y app/TESTING.md.
- **Decisiones/dudas**: primer rol operativo según el orden guardado; gestores parciales no reciben ADMIN; módulos M02/M12/M16 aún sin páginas; las autorizaciones backend legacy requieren otra entrega para garantizar toda §6 en vivo. No se modifica app/supabase ni se hacen commits.
- **Páginas wiki actualizadas**: ninguna; registro técnico en app/TESTING.md.
- **Verificación**: next typegen, tsc --noEmit, lint y Vitest en verde (12 archivos, 153 tests); git diff --check sin incidencias. No se ejecutó QA contra la base.

## [2026-10-21] código | M01-T07: editor reutilizable de horarios básicos

- **Resumen**: tipos manuales de `schedules`/`schedule_shifts` según la migración M01-T01, validación Zod con A1/B2/C1 y solapamientos, acciones OWNER/ADMIN y editor reutilizable con tokens existentes y controles de al menos 44 px. Sin cambios SQL ni al layout del admin.
- **Referencias**: `docs/pos-spec/M01-catalogo.md`, `app/supabase/migrations/20261020130000_m01_schedules_service_options.sql`, `app/TESTING.md`.
- **Páginas actualizadas**: ninguna página conceptual; registro técnico en `app/TESTING.md`.
- **Verificación**: typegen, tsc, lint; Vitest 96/96. No se verificó UI en navegador. La validación de solapamientos no es atómica entre sesiones concurrentes con la API y el SQL existentes.
- **Contradicciones detectadas**: A1 del encargo precisa que un día sin turnos queda cerrado cuando hay turnos en otros días; cero turnos en todo el horario significa 24 h.
- **Duración**: sesión M01-T07.

## [2026-10-21] código | M01-T07: segunda pasada de horarios según diseño

- **Resumen**: editor ajustado a la maqueta de horarios, mensajes exactos por campo, resumen semanal durante la edición y confirmación del último turno. La validación detecta la cola nocturna sobre el día siguiente, incluido el cruce semanal.
- **Referencias**: `_capturas/diseno-sprint1/M01-T07-horarios/README.md` y `maqueta.html` del repo principal (solo lectura); `app/TESTING.md`.
- **Páginas actualizadas**: ninguna página conceptual; se amplía el registro de QA.
- **Verificación**: typegen, tsc y lint sin errores; Vitest 99/99 (11 archivos). Sin QA visual ni cambios SQL.
- **Contradicciones detectadas**: ninguna; el encargo confirma que la superposición también incluye intervalos que empiezan en días distintos.
- **Duración**: segunda pasada M01-T07.

## [2026-10-21] código | M01-T07: acceso a Horarios y estados de guardado

- **Resumen**: página `/menu/horarios` con getSchedules y enlace desde Menú, lista vacía, esqueleto y errores recuperables. Editor con explicación previa al alta, resumen de datos guardados, distintivos de cambios pendientes, feedback accesible por turno y horas HH:mm.
- **Referencias**: `docs/pos-spec/M01-catalogo.md`, revisión de diseño del encargo y `app/TESTING.md`.
- **Páginas actualizadas**: ninguna página conceptual; registro de QA ampliado.
- **Verificación**: typegen, tsc y lint sin errores; Vitest 107/107 (12 archivos). Ocho pruebas nuevas de presentación y estados; sin QA interactivo ni escrituras en Supabase.
- **Contradicciones detectadas**: ninguna; el resumen ahora distingue datos persistidos de las ediciones locales.
- **Duración**: revisión de diseño M01-T07.


## [2026-10-21] code | M03-T01: zonas y columnas del plano (solo local)

- **Resumen**: Preparada la migración EXPAND `20261021140000_m03_zones.sql`, prueba SQL transaccional y tipos manuales. Zona Salón para mesas existentes, QR intactos, FK compuesta por restaurante y acceso de escritura OWNER/ADMIN. Sin aplicar a producción ni commit, push o PR.
- **Fuentes**: [M03, datos/reglas/casos límite](../docs/pos-spec/M03-zonas-mesas.md), [M00, transición de roles](../docs/pos-spec/M00-base.md).
- **Decisiones y dudas**: Coordenadas base cero y nullable, sin inventar distribución física; `sort_order` admite empates. La spec no fija origen de coordenadas, máximos ni normalización de nombres. RESTRICT bloquea borrar zonas con mesas; la gestión de esas mesas y sesiones queda para M03-T03. BRANCH_MANAGER queda pendiente de M00; este encargo exige OWNER/ADMIN.
- **Páginas actualizadas**: [[Wiki Index]], [[Activity Log]]. Sin páginas nuevas.
- **Verificación**: Evidencia y límites en [app/TESTING.md](../app/TESTING.md).


## [2026-12-17] código | Inventario, recetas, compras, gastos y ganancias

- **Resumen**: Módulo de inventario para restaurante con arranque guiado, descuento automático por receta, agotado automático, compras por pasos, conteo a ciegas, proveedores, gastos con categoría y ganancia real en Ventas. "Disponibilidad" pasa a ser la pestaña Agotados de Inventario. Corrección: los reportes de ventas ya no cuentan platos cancelados.
- **Páginas actualizadas**: [[Wiki Index]], [[Diseño: Cobro y Caja, Reportes, Inventario y Costos]]
- **Nuevas páginas**: [[Inventario y Ganancias]]
- **Contradicciones detectadas**: el diseño de septiembre descontaba al entregar e incluía mermas; quedó anotado en esa página.
- **Verificación**: [app/TESTING.md](../app/TESTING.md).
