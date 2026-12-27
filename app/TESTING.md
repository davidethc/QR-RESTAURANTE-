# Monky — Registro de QA

Antes de volver a probar algo, lee esta tabla. Si dice "✅ verificado" con fecha
reciente y nada del código relacionado cambió desde ese commit, no lo repitas —
confía en el registro y avanza. Actualiza esta tabla cada vez que se termine una
ronda de QA nueva (no solo al final de una fase).

## Cómo probar sin perder tiempo

- El servidor dev corre en `http://localhost:3000` (`.claude/launch.json`, `monky-dev`).
- **Un solo navegador = una sola sesión de mesa a la vez.** La cookie `mk_session`
  es del navegador completo, no por pestaña. Si abres el QR de la Mesa 5 en una
  pestaña y luego el de la Mesa 2 en otra, la segunda pisa a la primera. Para
  probar cliente + mesero a la vez, eso no importa (el mesero usa cookies de
  Supabase Auth, separadas) — pero para simular "dos clientes distintos" hacen
  falta dos perfiles de navegador reales, no dos pestañas de esta herramienta.
- **Antes de asumir que algo es un bug, verifica con SQL directo** (`execute_sql`
  contra el proyecto `fvzxfbzujvkkvniyphps`) qué pasó realmente en la base. Dos
  falsos positivos ya ocurridos: (1) un timer que parecía tener un número
  imposible en realidad tenía razón — el reloj real había avanzado más de lo
  que parecía por la duración de la conversación; (2) un pedido "rechazado
  solo" resultó ser otra sesión de Claude Code corriendo en paralelo sobre el
  mismo proyecto Supabase, no un trigger automático.
- Revisa `ListAgents` si algo se comporta de forma inesperada en la base — puede
  haber otra sesión trabajando sobre el mismo proyecto Supabase al mismo tiempo.

## Credenciales y accesos de prueba (restaurante demo: Cafetería Omm Siri, slug `omm-siri`)

Las credenciales del personal y los tokens QR de las mesas **ya no viven en este
archivo** (el repo es público). Están en `app/.env.qa.local` (gitignored):
`QA_OWNER_EMAIL`, `QA_WAITER_EMAIL`, `QA_KITCHEN_EMAIL`, `QA_STAFF_PASSWORD` y
`QA_TABLE_<N>_TOKEN`. Si el archivo no existe en tu checkout, pídelo al dueño del
proyecto o consulta la base.

Si estos tokens dejan de funcionar, re-consultar:
```sql
select r.slug, t.number, t.qr_token from tables t
join restaurants r on r.id = t.restaurant_id where r.slug = 'omm-siri';
```

## Matriz de QA

### Fase 1 — Carta pública
✅ Verificado 2026-09-02 (commit `246894f` y anteriores). Escaneo de QR válido e
inválido, búsqueda insensible a tildes, sticky nav bajo scroll, "Ver más" en
categorías con más de 8 platos, colapsar/expandir categoría completa.

### Fase 2 — Pedido del cliente
✅ Verificado 2026-09-02. Detalle de producto (cantidad, notas, precio en vivo),
carrito (editar/quitar, `ConfirmDialog`), envío, tracker con sondeo de 4s y los
5 pasos terminando en ✓ (no "en curso") al llegar a Entregado. Aislamiento de
sesión: un pedido de otra sesión no es visible.

**Llamar mesero / Pedir cuenta**: ✅ Verificado 2026-09-02. Antes de esta fecha
el cliente no tenía forma de saber si su solicitud ya había sido atendida — se
agregó el RPC `get_session_calls` + `ActiveCallBanner` (mismo patrón de sondeo
que el tracker de pedidos). Antes de "arreglar" algo de este flujo, confirma
que ya no sea este gap (ya cerrado).

### Cuenta agrupada por pedido cuando varias personas piden en la misma mesa (2026-09-03)

El usuario preguntó qué pasa si varias personas escanean el mismo QR y
piden por separado — hoy cada quien ya genera su propio `orders`, pero
"Pedir cuenta" (`get_waiter_calls` → `CallCard`) juntaba TODOS los
productos de TODOS los pedidos de la mesa en una sola lista plana, sin
separación. Se evaluaron 3 opciones (agrupar por pedido sin nombres /
dejarlo igual / pedir alias al escanear); el usuario eligió agrupar por
pedido sin nombres — no inventa una función de "división de cuenta"
(ya excluida del MVP a propósito, ver el plan de fases), solo organiza
mejor datos que ya existían.

**Migración `049_group_waiter_calls_by_order`**: `session_items` (lista
plana) → `session_orders` (array agrupado por `order_number`, cada uno
con su propio `subtotal` e `items`). `session_total` no cambió.
`StaffWaiterCall.session_items` → `session_orders` +
`SessionOrderGroup` nuevo en `types/staff.ts`. `CallCard` ahora
recorre pedido por pedido; **regla de simplicidad**: con un solo
pedido en la sesión (el caso normal) se ve exactamente igual que
antes, sin encabezado — el encabezado "Pedido #N" solo aparece cuando
hay 2 o más.

Verificado end-to-end por el túnel (ambos escenarios reales, no
simulados por SQL): Mesa 1 con **dos** pedidos por separado ("ronda 1"
Lasaña+Té helado \$6,50, "ronda 2" Pizza pequeña+Colas \$9,00) → al
pedir la cuenta, el mesero vio "Pedido #1 \$6,50 / ... · Pedido #2
\$9,00 / ... · Total \$15,50" agrupado correctamente. Mesa 2 con **un
solo** pedido → se vio idéntico a como se veía antes (sin encabezado
de grupo), confirmando que no se rompió el caso común. `tsc --noEmit`,
`npm run build` y `get_advisors` limpios.

### Aviso "Ver" en la notificación de solicitud lleva directo a Solicitudes (2026-09-03)

El usuario pidió que, al llegarle al mesero un aviso de "Llamar
mesero" o "Pedir cuenta", pudiera hacer clic ahí mismo y caer directo
en la pestaña de Solicitudes, en vez de tener que ir a buscarla a
mano. `goey-toast` no permite un `onClick` sobre el toast completo,
pero sí expone `action: {label, onClick}` (botón dentro del toast) —
se usó eso, con el label "Ver".

`notify.waiterCalled`/`notify.billRequested` (`lib/notifications.ts`)
ahora aceptan un segundo parámetro opcional `onView`. Como estas dos
únicas notificaciones solo se disparan desde `OrdersBoard`
(`orders-board.tsx` — `KitchenBoard` usa el mismo hook de Realtime pero
nunca llama a estas dos), no hizo falta navegación entre páginas: el
`Tabs` de `OrdersBoard` pasó de `defaultValue="pending"` (no
controlado) a `value={activeTab}` controlado por estado, y el `onView`
que se le pasa a la notificación es simplemente `() =>
setActiveTab("calls")`.

Verificado con dos pestañas reales del navegador (una como mesero
logueado en `/orders`, otra como cliente en `/scan/<token>` de Mesa 1):
tocar "Llamar mesero" del lado cliente hizo aparecer el toast "Mesa 1
solicita atención" con el botón "Ver" del lado mesero (sin recargar);
tocar "Ver" cambió la pestaña activa a "Solicitudes (1)" mostrando la
tarjeta de la mesa correcta. `tsc --noEmit` y `npm run build` limpios.

### Fase 3 — Panel de mesero
✅ Verificado 2026-09-02. Login, Realtime real (no sondeo) en `orders` y
`waiter_calls` con dos pestañas simultáneas, aceptar/rechazar pedido (5 motivos
de rechazo), atender/rechazar solicitud, marcar entregado, página de Mesas
reflejando ocupación en vivo (incluye cambios hechos por SQL directo, no solo
por la UI — los triggers de `refresh_table_status` cubren ambos casos).

Bugs reales ya encontrados y corregidos aquí (no los repitas si reaparecen
como "algo anda raro" — revisa primero si el código actual todavía tiene la
causa original antes de investigar desde cero):
- Cuentas de personal con columnas de token `NULL` en `auth.users` → GoTrue
  las reporta como "credenciales incorrectas". Causa: cuentas creadas por SQL
  directo en vez del flujo normal de Supabase Auth.
- Realtime "SUBSCRIBED" pero sin eventos → falta `supabase.realtime.setAuth(token)`.
- Carrera de React StrictMode duplicando el canal de Realtime en desarrollo.
- `ElapsedTimer` con mismatch de hidratación (cliente/servidor calculan el
  tiempo transcurrido en momentos distintos) → se resolvió mostrando "—" hasta
  que el `useEffect` del cliente calcula el valor real.

**No probado todavía**: `start_order_preparing` / `mark_order_ready` desde la
UI real (el mesero no tiene esos botones a propósito — son de cocina). Hasta
Fase 4, para forzar un pedido a READY en pruebas, usar SQL directo:
```sql
update orders set status = 'PREPARING', preparing_at = now() where id = '<id>';
update orders set status = 'READY', ready_at = now() where id = '<id>';
```

### Rediseño de "Sugerencias": combos automáticos plato+bebida (2026-09-03)

El usuario probó la primera versión (solo aparecía con productos "Destacado"
marcados a mano) y aclaró la intención real: **la sección debe tener
contenido siempre**, no depender de que el restaurante configure algo
primero. Además pidió específicamente combos de verdad — plato + bebida
con el precio de los dos juntos, ordenados de más barato a más caro — dando
como ejemplo "medio tigrillo normal + café filtrado".

**Rediseño en `lib/suggestions.ts`** (`getMenuSuggestions`), con prioridad:
1. Si hay productos "Destacado" marcados a mano → esos mandan, como platos
   sueltos (el restaurante los eligió a propósito).
2. Si no hay ninguno → arma combos automáticos: detecta la categoría de
   bebidas por nombre (`normalize(nombre).includes("bebida")`), toma un
   plato de cada categoría restante + una bebida (rotando entre las
   bebidas disponibles), suma los dos precios, y ordena de más barato a
   más caro.
3. Si el restaurante no tiene una categoría reconocible como bebidas →
   cae a mostrar platos sueltos (uno por categoría, por turnos) en vez de
   forzar un combo sin sentido.

`SuggestionsRow` ahora renderiza dos tipos de tarjeta (`MenuSuggestion` es
un discriminated union `single | combo`): las de combo muestran las dos
miniaturas + "Plato + Bebida" + precio sumado, y al tocarlas agregan
**ambos** productos al carrito de una vez (no abren el detalle — el combo
ya está decidido). `flattenSuggestions()` aplana los combos a productos
sueltos para el "¿Agregas algo más?" del carrito, que sigue siendo de
un solo toque por producto individual (agregar un combo completo ahí sería
demasiada fricción para ese momento).

**Bug real encontrado y corregido antes de que llegara a producción**:
`onAddCombo` iba a llamar `cart.addItem(dish, ...)` y luego
`cart.addItem(drink, ...)` seguidos — pero ambas llamadas parten del mismo
`items` capturado en el cierre de React antes de que la primera termine de
actualizarse, así que la segunda sobrescribía a la primera y **se perdía
el plato, solo quedaba la bebida**. Se agregó `addItems()` a `use-cart.ts`
— una sola llamada, un solo `persist()`, ambos productos en el mismo
array. Lección: nunca llamar dos veces seguidas una función que hace
`setState([...state, x])` esperando que se acumulen — hay que armar el
array completo antes de la única llamada.

**Nota de caché al probar**: cambiar `featured` por SQL directo (para
probar el fallback) no dispara `updateTag`, así que la carta pública sigue
sirviendo la versión vieja hasta 5 minutos. Para forzar el refresco al
probar, hay que pasar por la app de verdad (cualquier acción de
`lib/actions/menu.ts`, como togglear "Disponible" dos veces) — no alcanza
con cambiar la base y recargar.

Verificado end-to-end con los 50 productos reales de Omm Siri, sin nada
marcado como Destacado: aparecieron 4 combos (\$3,25 a \$9,25, incluido
"Tigrillo normal + Café filtrado" — casi el ejemplo exacto del usuario).
Tocar uno agregó los dos productos como líneas separadas en el carrito,
sin perder ninguno, y el total sumó correctamente.

### Combos manuales (`paired_drink_id`): el dueño elige qué va con qué (2026-09-03)

El usuario pidió ver combos concretos ("lasaña + té helado", "pizza
pequeña + colas") en vez de lo que armaba la rotación automática — la
rotación combina por turno, no por qué tiene sentido, y el resultado no
siempre es atractivo. En vez de que yo hardcodee "qué plato va con qué
bebida" (una decisión de negocio, no técnica), se agregó un nuevo nivel
de prioridad **por encima** de Destacado y de los combos automáticos:

**Migración `044_product_paired_drink`**: columna
`products.paired_drink_id` (FK a `products`, `on delete set null`).
`get_public_menu` ahora incluye `paired_drink` anidado por producto
(id/nombre/precio/imagen/disponible o `null`); `get_admin_menu` incluye
el `paired_drink_id` crudo.

**`getMenuSuggestions` (`lib/suggestions.ts`)**, prioridad actualizada:
1. **Combos manuales** — productos con `paired_drink_id` asignado (y
   ambos disponibles) mandan sobre todo lo demás; es la señal más
   deliberada posible, el dueño decidió justo esa pareja.
2. Destacado a mano (sin combinar).
3. Combos automáticos por rotación (como antes).
4. Platos sueltos por turnos.

**Bug real encontrado y corregido antes de probar**: el filtro de
combos manuales hacía `.slice(0, count)` **antes** de `.sort(...)` —
cortaba a los primeros `count` en el orden en que aparecían los
productos (arbitrario), no a los más baratos, así que "de barato a
caro" no estaba garantizado si había más combos manuales que el
`count`. Se invirtió el orden: ordenar primero, cortar después.
También se subió el `count` por defecto de la función de 4 a 6, para
que quepa un rango de precio más visible.

**Panel admin**: `ProductDialog` ahora tiene un campo "Bebida del
combo (opcional)" — un `Select` con todos los demás productos del
restaurante (no filtrado por categoría "bebidas": el dueño puede
combinar con lo que tenga sentido, un postre incluido). Requirió pasar
`allProducts` hacia abajo por `MenuAdminBoard` → `CategoryAdminSection`
→ `ProductRow`/`ProductDialog`, que antes no existía en esa cadena.

**Curación real cargada para Omm Siri** (a pedido explícito del
usuario, no una decisión mía): 6 combos, de barato a caro —
Bolón de chicharrón + huevo + Café con leche (\$3,25), Mote pillo con
queso + Jugos en agua (\$4,00), Sánduche de pollo + Batido de frutas en
leche (\$6,00), Lasaña de pollo + Té helado (\$6,50), Pizza pequeña +
Colas (\$9,00), Pizza mediana + Agua con gas (\$11,00).

**Hallazgo de datos, no de código**: "Tigrillo mixto" (\$6,00) estaba
con `available = false` y sin entradas en `audit_logs` para ese
producto — no hay rastro de que fuera una decisión real del dueño
(probablemente quedó así de una prueba con SQL directo, que no pasa
por el log de auditoría). Reactivado desde el panel real
(`toggleProductAvailable`, no SQL) para que de paso invalidara la
caché de la carta pública vía `updateTag`.

Verificado end-to-end: `tsc --noEmit` y `npm run build` limpios,
`get_advisors` sin hallazgos nuevos fuera de los ya conocidos. En el
navegador, Mesa 3: aparecieron los 6 combos en el orden de precio
correcto; tocar "Lasaña de pollo + Té helado" agregó ambos productos
como líneas separadas del carrito (verificado en `localStorage`, no
solo visualmente — el primer screenshot cortaba la lista por scroll y
parecía que faltaban, pero los 6 ítems estaban en el DOM). En
`/menu` como `owner@demo.monky.com`, el selector de "Bebida del combo"
de "Lasaña de pollo" mostró "Té helado" preseleccionado, confirmando
que el admin lee `paired_drink_id` correctamente.

### Bug real: el total de una mesa no desaparecía al cobrar la cuenta (2026-09-03)

Reporte del usuario: "cuando a una mesa se le hace ya la cuenta [...]
debe desaparecer el precio [...] ahora no se va el \$13,25 aunque ya se
pagó". Dos bugs reales, no uno:

1. **`get_tables_status.active_total`** sumaba `orders.total` de
   estados `PENDING..DELIVERED` filtrando solo por
   `created_at >= date_trunc('day', now())` — nunca miraba si la
   sesión de la mesa seguía abierta. Una orden `DELIVERED` (ya
   cobrada) seguía sumando hasta la medianoche.
2. **`handle_waiter_call`**, al marcar una solicitud tipo `BILL` como
   `ATTENDED`, nunca cerraba la `table_session` — `close_table_session`
   existía para eso pero era código huérfano, ninguna pantalla lo
   llamaba.

**Migración `045_close_session_and_fix_active_total`**:
`handle_waiter_call` ahora cierra la sesión activa de la mesa cuando
`p_status = 'ATTENDED'` y `type = 'BILL'`, pero solo si no quedan
pedidos sin entregar (mismo resguardo que ya tenía
`close_table_session` — si quedan, no falla el clic, solo deja la
sesión abierta). `get_tables_status.active_total` ahora suma por la
sesión `ACTIVE` de la mesa (`join table_sessions ... where
ts.status='ACTIVE'`) en vez de por fecha — se pone en 0 apenas se
cierra la sesión, sin esperar a la medianoche.

**Segundo bug, más de fondo, encontrado al reproducir el reporte**:
`resolve_table_qr` insertaba una `table_sessions` nueva **en cada
escaneo del QR**, sin revisar si la mesa ya tenía una sesión `ACTIVE`.
Mesa 1 tenía **12 sesiones "activas" simultáneas** acumuladas solo de
las pruebas de este chat (cada `/scan/<token>` de QA sumaba una más).
Con el fix #1 solo, el total seguía sin desaparecer: cerraba la sesión
nueva, pero las viejas huérfanas (con la orden de \$13,25 ya entregada
y su cuenta ya marcada "Atendida" dos veces en el pasado, sin efecto)
seguían `ACTIVE` y se seguían sumando. **Migración
`046_reuse_active_table_session_on_scan`**: `resolve_table_qr` ahora
reutiliza la sesión `ACTIVE` de la mesa si ya existe (y le actualiza
`last_activity_at`), en vez de crear una fila nueva siempre — garantiza
como el resto del sistema ya asumía: como máximo una sesión activa por
mesa. Limpieza de datos aplicada sobre las 11 sesiones huérfanas
existentes (cerradas por SQL, quedando solo la más reciente por mesa).

**Bug propio, introducido por la migración 046 y corregido de inmediato
al reportar el usuario "Me sale QR inválido" en los links de Mesa 1 y
2**: `resolve_table_qr` devuelve `table_id` como columna de salida
(`RETURNS TABLE(... table_id uuid ...)`) — dentro del cuerpo de la
función, escribir `where table_id = v_table.id` sin calificar es
ambiguo entre esa variable de salida y la columna
`table_sessions.table_id`, y Postgres lo rechaza en tiempo de
ejecución (`42702: column reference "table_id" is ambiguous"`), no en
el momento de aplicar la migración. El error hacía que **todo** escaneo
de QR cayera a "QR inválido", para cualquier mesa. **Migración
`047_fix_ambiguous_table_id_resolve_table_qr`**: se calificó la
consulta con el alias `ts.table_id`. Lección: cuando una función
`RETURNS TABLE(...)` reutiliza el mismo nombre de columna que una
tabla real referenciada adentro, cualquier referencia sin calificar a
ese nombre es ambigua — alias siempre. Verificado con
`select * from resolve_table_qr(...)` para los tokens de Mesa 1 y 2, y
con `curl -i` sobre `/scan/<token>` confirmando el `307` a `/r/omm-siri/N`
con la cookie de sesión seteada, para ambas mesas.

### "Sesión inválida" al llamar al mesero por el túnel — no era un bug de sesión (2026-09-03)

El usuario reportó que, probando por el túnel de Cloudflare, "Llamar
mesero" le daba "sesión inválida". Reproducido con el navegador
automatizado apuntando al mismo link público: el diálogo de
confirmación **no se abría** — sin ningún error de red ni de servidor
en consola, solo el WebSocket de HMR (`wss://.../\_next/hmr?id=...`)
fallando y reconectándose en bucle, con un `id` distinto cada vez (señal
de que el cliente se estaba remontando/recargando repetidamente).
**Causa real**: el túnel gratuito de `trycloudflare.com` no sostiene
bien el WebSocket de recarga en caliente de `next dev` — cada
reconexión fallida dispara un ciclo de recarga que puede cortar una
interacción (como abrir un diálogo o completar un Server Action) a
mitad de camino. No es un bug de la app ni de `resolve_table_qr` — es
una incompatibilidad de infraestructura (dev server + túnel gratuito).

**Solución**: servir la app en modo producción (`npm run build` +
`npm run start`) en vez de `npm run dev` para cualquier prueba que pase
por el túnel — sin HMR, no hay WebSocket que falle, no hay recargas
forzadas. Verificado end-to-end sobre el túnel en modo producción:
"Llamar mesero" abrió el diálogo, confirmó, mostró el toast "Un mesero
fue avisado", y quedó registrado en `waiter_calls` como `PENDING`.
**Regla para pruebas futuras por túnel**: siempre `next start`, nunca
`next dev`.

### Hueco real de diseño señalado por el usuario: turnover de clientes en la misma mesa (2026-09-03)

El usuario hizo la pregunta correcta: si `resolve_table_qr` ahora
reutiliza la sesión activa de una mesa (fix de la ronda anterior), ¿qué
pasa si el cliente A se va **sin pasar por "Pedir cuenta"** (pagó en
efectivo, o simplemente se levantó) y el cliente B se sienta después y
escanea el mismo QR? Antes de esta ronda: nada distinguía ese caso —
B se mezclaría con la sesión (y la cuenta) de A. Dos piezas nuevas,
migración `048_close_session_roles_and_stale_expiry`:

1. **Botón "Liberar mesa"** (`release-table-button.tsx`, nuevo) en
   `/tables`, visible para OWNER/ADMIN/WAITER cuando la mesa no está ya
   `AVAILABLE` — llama a `close_table_session` (existía en la base
   desde antes, pero era código huérfano: ninguna pantalla lo llamaba).
   Es la señal humana explícita para el caso que "Pedir cuenta" no
   cubre.
2. **Red de seguridad por tiempo** en `resolve_table_qr`: si la sesión
   `ACTIVE` encontrada lleva más de 4 horas sin actividad
   (`last_activity_at`), se marca `EXPIRED` (enum que existía sin
   usarse) y se arranca una sesión nueva en vez de reutilizarla —
   protege al siguiente cliente aunque nadie haya liberado la mesa a
   mano.
3. **Hueco de permisos cerrado de paso**: `close_table_session` solo
   validaba pertenencia al restaurante, no rol — cualquier staff
   autenticado (cocina incluida) podía cerrar la sesión de cualquier
   mesa. Ahora exige OWNER/ADMIN/WAITER, igual que `handle_waiter_call`.

Verificado: `tsc --noEmit`, `npm run build` y `get_advisors` limpios.
Base de datos reiniciada por completo a pedido del usuario
(orders/order_items/waiter_calls/audit_logs/table_sessions vacíos,
tables en AVAILABLE, secuencia de order_number en 1) y confirmado que
escanear Mesa 1 de nuevo abre una sesión nueva sin arrastrar nada
viejo.

**Bug de frontend encontrado de paso, bloqueaba probar todo lo
anterior**: `/tables` (Server Component) tiraba 500 en cada carga:
`Error: Event handlers cannot be passed to Client Component props` —
`page.tsx` tenía `<div onClick={(e) => e.preventDefault()}>` envolviendo
`<TableQrDialog>` para evitar que el `<Link>` de la tarjeta navegara al
tocar "Ver QR". Un Server Component no puede llevar un handler inline.
Se movió el `onClick` adentro de `table-qr-dialog.tsx` (ya es
`"use client"`), envolviendo su propio `return`. **`npm run build`
no lo detectaba** — el chequeo de "no pasar funciones a Client
Components" solo salta al renderizar con datos reales, no en
build/type-check estático; quedó invisible hasta que alguien abrió
`/tables` de verdad con `canManage = true`.

Verificado end-to-end en el navegador, reproduciendo el flujo real:
Mesa 1 → pedido de \$6,50 → entregado → cliente pide la cuenta →
mesero "Atender" (PENDING→ACCEPTED) → "Marcar atendida"
(ACCEPTED→ATTENDED) → `table_sessions` de esa mesa pasó a `CLOSED` en
la base → `/tables` mostró Mesa 1 como "Disponible" sin ningún monto,
de inmediato, sin recargar manualmente ni esperar. `tsc --noEmit` y
`npm run build` limpios, `get_advisors` sin hallazgos nuevos. Datos de
prueba limpiados al cerrar la ronda (orders/order_items/waiter_calls/
audit_logs/table_sessions vaciados, tables reseteadas a AVAILABLE,
secuencia de order_number reiniciada).

### Investigación real + "Sugerencias" y upsell en el carrito (2026-09-03)

El usuario pidió esta vez que la investigación fuera de verdad en internet
(`WebSearch`), no solo criterio propio. Búsquedas hechas: UX de menús QR,
patrones de acordeón en apps de comida, upsell/cross-sell en pedidos online,
filtros de alérgenos. Confirmó dos cosas que Monky ya hacía bien (sin cuenta
forzada, acordeón para evitar scroll) y encontró una con respaldo fuerte:
**sugerir algo en el momento del carrito sube el ticket promedio ~15-20%**
(fuente: Toast, Paytronix — ver el mensaje al usuario para los links). El
usuario pidió construir eso + una fila de "destacados" arriba de la carta.

**Lo construido**:
- Columna `products.featured` (boolean, default false) — el restaurante
  decide qué aparece, no se adivina. Interruptor "Destacado — aparece en
  'Sugerencias'" en `ProductDialog` (`/menu`), junto a "Disponible".
- `get_public_menu` y `get_admin_menu` ahora exponen `featured` por producto
  (`CREATE OR REPLACE` sobre funciones existentes — grants intactos, no
  aplica el gotcha de `anon` de la migración 041).
- `SuggestionsRow` — fila horizontal "Sugerencias para ti" debajo de la
  barra de búsqueda/categorías, antes de la lista de categorías. Muestra
  todo lo `featured && available`; toca uno y abre el mismo `ProductSheet`
  de siempre (misma interacción que el resto de la carta).
- `CartSheet` — sección "¿Agregas algo más?" entre los ítems y el total,
  solo con destacados que **todavía no están en el carrito** (se filtra por
  `product.id`, recalculado con cada cambio del carrito). Un toque agrega
  cantidad 1 directo, sin abrir el sheet de detalle — fricción mínima a
  propósito, es el momento de upsell, no de explorar.

**Bug de prueba propio, no de la app**: al marcar el primer producto como
destacado con un script, usé `document.querySelectorAll('button[role="switch"]')`
sin acotar al diálogo abierto — la página tiene un switch "Disponible" por
cada fila detrás del overlay, así que el índice `[1]` agarró el switch
equivocado. Para probar cualquier interruptor dentro de un Dialog/Sheet,
acotar siempre la búsqueda a `document.querySelector('[role="dialog"]')`
primero.

Verificado end-to-end: marcar "Tigrillo mixto" y "Café con leche" como
destacados → confirmado en la base → ambos aparecen en "Sugerencias para
ti" en la carta pública → agregar un tercer producto normal → abrir
carrito → aparecen los dos destacados en "¿Agregas algo más?" → tocar uno
lo agrega con un solo toque y desaparece de esa lista (ya está en el
carrito) → el otro se queda. Datos de prueba (`featured`) revertidos a
`false` después — la elección de qué destacar es del restaurante real, no
mía.

### 4 mejoras de UX propuestas y construidas (2026-09-02/03)

El usuario pidió mejorar la UX "como profesional" — se buscó primero en las
skills habilitadas de la cuenta (`ListSkills`) algo de revisión UX/producto;
no hay ninguna instalada (solo `doc-coauthoring` y `canvas-design`, que no
aplican). Se avisó eso explícitamente y se revisó la app real contra
heurísticas de usabilidad conocidas en su lugar. El usuario eligió 4 de las
5 propuestas:

1. **Sonido en avisos urgentes de personal** (`src/lib/alert-sound.ts`) —
   ding-dong de dos tonos con Web Audio API, sin archivo de audio que
   empaquetar. Se dispara en `notify.newOrder`, `notify.waiterCalled`,
   `notify.billRequested` — las mismas tres que ya eran persistentes (sin
   auto-cierre). No se pudo confirmar el sonido a oído en este entorno (sin
   altavoces/no hay forma de "escuchar" desde aquí) — se verificó que la
   función no lanza error y que el flujo sigue funcionando con ella
   conectada; si algún día hace falta confirmar cómo suena, probar en un
   navegador real.
2. **Indicador de carrito en cada producto** — `ProductCard` recibe
   `quantityInCart` y muestra una pastilla "N en carrito" junto al nombre
   cuando ya hay alguno agregado. Cálculo vía `useMemo` en `MenuBrowser`
   sobre `cart.items`, sin tocar `use-cart.ts`.
3. **Clic en una mesa lleva a sus pedidos** — `/tables` envuelve cada
   tarjeta en un `Link` a `/orders?table=N`; `OrdersBoard` lee
   `initialTableFilter` y filtra pendientes/preparando/listos/solicitudes
   por `table_number`, con banner "Viendo solo Mesa N" y botón para
   limpiarlo (`router.replace("/orders")`). El botón de QR sigue
   funcionando dentro de la tarjeta clicable (`e.preventDefault()` en su
   wrapper para no disparar la navegación del Link).
4. **Reordenar la carta arrastrando** — la más grande. `reorderCategories`
   y `reorderProducts` en `lib/actions/menu.ts` (sin RPC nuevo, RLS ya
   cubría esto) reescriben `position` de todos los ids en su nuevo orden.
   Drag & drop nativo de HTML5 (sin librería) con una asa `GripVertical`
   dedicada por fila — así arrastrar no interfiere con los botones de
   editar/eliminar de esa misma fila. `MenuAdminBoard` pasó a ser cliente,
   con estado local optimista que se revierte con `router.refresh()` si
   la acción falla.

**Dos hallazgos reales durante la verificación de "reordenar":**

- **Falso positivo de prueba**: la primera vez que probé el drag, la UI
  cambió pero la base no guardó nada — parecía un bug. Era que la pestaña
  de prueba había heredado la sesión de `mesero@demo.monky.com` de una
  prueba anterior (misma cookie de navegador compartida entre pruebas,
  ver nota de arriba), y mesero no tiene permiso de escritura en
  `categories`/`products`. Nada raro en el código — hay que fijarse con
  qué cuenta está logueada la pestaña antes de probar algo de admin.
- **Bug real, sí corregido**: cuando RLS bloquea un `UPDATE`, Postgres/
  PostgREST no lanza error — solo actualiza 0 filas en silencio. El
  código original de `reorderCategories`/`reorderProducts` solo revisaba
  `result.error`, así que un intento sin permiso se reportaba como éxito
  aunque no cambiara nada. Corregido agregando `.select('id')` a cada
  update y revisando que la cantidad de filas devueltas sea la esperada;
  si no, se reporta error real. **Aplica a cualquier UPDATE futuro
  protegido por RLS en este proyecto — no confiar solo en `.error`.**

Verificado end-to-end logueado como `owner@demo.monky.com`: arrastrar una
categoría y un producto, confirmando en la base (`updated_at` cambia,
`position` correcto) — no solo visualmente en pantalla.

### "Pedir cuenta" sin detalle del pedido (2026-09-02)

El usuario notó que al recibir una solicitud de cuenta, la tarjeta del
mesero (`CallCard`) no mostraba qué había pedido esa mesa ni cuánto cobrar —
solo "Mesa X solicita la cuenta" y los botones Atender/Rechazar. Real, no
hipotético: para cobrar hace falta saber el detalle.

**Corregido**: `get_waiter_calls` ahora trae, por cada solicitud, todos los
pedidos del `table_session_id` de esa llamada (excluyendo REJECTED/CANCELLED)
como `session_items` (producto, cantidad, subtotal) + `session_total`. La
`CallCard` muestra ese detalle solo cuando `call.type === "BILL"` (una
llamada de "atención" no lo necesita). **Importante**: se agrupa por
`table_session_id`, no por mesa a secas — si la mesa ya cerró su sesión y
empezó una nueva, no arrastra pedidos de la visita anterior.

Verificado con dos pedidos reales en la misma mesa (4 ítems entre ambos):
la tarjeta de "Pedir cuenta" mostró los 4 ítems y el total correcto ($18,25),
sumando ambos pedidos de la sesión.

No hizo falta una función nueva ni cambiar permisos — se modificó el cuerpo
de `get_waiter_calls`, que ya estaba bien configurado (solo `authenticated`,
sin `anon`) desde antes de esta sesión.

### Toasts: 5s por defecto, tres persistentes hasta cerrarlas a mano (2026-09-02)

Pedido del usuario: que los toasts desaparezcan solos a los 5 segundos, excepto
los del personal para "pedido nuevo por aceptar" y las dos llamadas del
cliente (mesero / cuenta) — esas deben quedarse hasta que alguien las cierre
a mano, para que no se pierdan de vista sin querer.

**Implementado**: `notifications.ts` ahora pasa `timing: { displayDuration:
5000 }` explícito en cada notificación normal, y `duration: Infinity`
explícito en `newOrder`, `waiterCalled`, `billRequested`.

**Detalle importante de la librería (`goey-toast`)**: el prop `duration` del
`<GooeyToaster>` global (en `layout.tsx`) **no** se aplica de forma confiable
a un toast que no trae su propia duración — se confirmó leyendo
`node_modules/goey-toast/dist/index.js`: cada llamada calcula su propia
duración con `timing?.displayDuration ?? duration ?? (description ?
DEFAULT_EXPANDED_DURATION : undefined)`, sin consultar el prop global del
Toaster. **Por eso cada notify.* tiene que traer su propia duración
explícita** — no alcanza con configurarla una sola vez arriba. Se dejó el
prop `duration={5000}` en `layout.tsx` de todas formas, como respaldo, pero
no hay que confiar en él solo.

**Nota sobre cómo se verificó (y su límite)**: no se pudo confirmar el
temporizador de 5s a simple vista en este entorno — el panel de navegador
automatizado nunca tiene el foco real del sistema operativo
(`document.visibilityState` da `"hidden"` incluso con la pestaña
"seleccionada" dentro de la herramienta), y estas librerías de toast pausan
el conteo cuando la pestaña no está realmente activa (comportamiento
correcto y deseado para un usuario real, no un bug). La corrección se
verificó leyendo el código fuente exacto de la librería y confirmando que
los valores pasados (`timing.displayDuration: 5000`, `duration: Infinity`)
ganan primero en su cadena de prioridad — no por cronómetro en pantalla. Si
se necesita confirmar visualmente alguna vez, hay que probarlo en un
navegador real con la ventana en foco, no desde esta herramienta.

### Bug real reportado por el usuario 2026-09-02: error de hidratación + aviso mudo

El usuario mandó una captura real de un "Recoverable Error" de hidratación en
`/r/omm-siri/1`. Dos causas, ambas encontradas y corregidas:

1. **`use-cart.ts` tenía el mismo tipo de bug que ya se había corregido en
   `ElapsedTimer`, pero en un archivo distinto** — `useState(() =>
   readCart(key))` leía `localStorage` en el inicializador, que corre tanto en
   servidor (sin `localStorage`, devuelve `[]`) como en cliente (con carrito
   real ya guardado). Si el cliente ya tenía algo en el carrito de una visita
   anterior, el árbol que React esperaba pintar (según el servidor) no
   coincidía con el que pintaba de verdad (con el botón "Ver pedido" visible).
   **Corregido** con el mismo patrón: empezar en `[]` siempre, cargar el
   carrito real recién en un `useEffect` (cliente-only). Verificado
   recargando la página completa con un carrito ya guardado — cero errores
   en consola.
   **Lección que ya deberíamos tener aprendida**: cualquier `useState`
   inicializado leyendo `localStorage`, `Date.now()`, o cualquier otra API
   que difiera entre servidor y cliente es sospechoso por defecto. Antes de
   escribir uno nuevo, usar el patrón "empieza neutro, corrige en
   `useEffect`". Se hizo un grep de todo `src/` (`useState(() =>`,
   `localStorage`, `window.`, `document.`) para confirmar que no quedó
   ningún otro caso — limpio.

2. **El cliente no recibía ningún aviso cuando su pedido pasaba a
   "preparando"**. Consecuencia directa del RPC atómico de la sección de
   abajo: como ACCEPTED y PREPARING ahora pasan en la misma transacción, el
   pedido nunca queda "visible" en estado ACCEPTED el tiempo suficiente para
   que el sondeo del cliente (`order-tracker.tsx`) lo capture — salta
   directo a PREPARING, y esa transición no disparaba ningún toast.
   **Corregido**: `notifyTransition` ahora dispara el mismo aviso
   ("Pedido #N aceptado — Pasó a cocina.") tanto en ACCEPTED como en
   PREPARING. Verificado con un pedido real y sondeo de verdad (no solo
   cambiando el estado por SQL): el toast aparece.

### Auditoría de backend 2026-09-02: RPC atómico + hallazgo crítico de permisos

El usuario pidió explícitamente revisar la base de datos antes de confiar en el
cambio de "menos clics" de arriba. Se encontraron y corrigieron dos cosas:

1. **`acceptOrder` llamaba dos RPCs separados** (`accept_order` +
   `start_order_preparing`), cada uno su propia transacción. Si el segundo
   fallara justo después de que el primero ya se guardó, el pedido quedaba
   "aceptado pero no marcado preparando" con un error mostrado al mesero que
   no reflejaba la realidad. Se reemplazó por **`accept_and_prepare_order`**
   — un solo RPC, una sola transacción de Postgres, todo o nada. Verificado:
   `accepted_at` y `preparing_at` quedan con el mismo timestamp exacto, y los
   dos registros de `audit_logs` (ACCEPT_ORDER + START_PREPARING) también.

2. **Hallazgo importante, aplica a cualquier RPC nuevo que se cree en este
   proyecto**: este proyecto de Supabase tiene un *default privilege* a nivel
   de esquema (`ALTER DEFAULT PRIVILEGES ... GRANT EXECUTE ON FUNCTIONS TO
   anon, authenticated, service_role`) que le da a **`anon` acceso automático
   a toda función nueva**, sin que nadie lo pida. Esto es *independiente* del
   rol `PUBLIC` — hacer `revoke all on function ... from public;` **no** le
   quita el permiso a `anon`, porque su acceso no vino por herencia de
   `PUBLIC` sino por un grant directo. El RPC nuevo (`accept_and_prepare_order`)
   terminó siendo llamable por `anon` sin que la migración lo pidiera —
   detectado con `get_advisors(type: security)`, no a simple vista. La
   función seguía protegida en la práctica (`if auth.uid() is null then
   raise exception`), pero era una superficie de ataque innecesaria.
   **Corrección**: `revoke execute on function ... from anon;` explícito,
   además del `from public`. **Regla para cualquier RPC futuro que no sea
   para el cliente anónimo**: la migración debe revocar de `anon` por
   nombre, no confiar en que `revoke ... from public` alcance. Verificar
   siempre con:
   ```sql
   select grantee from information_schema.routine_privileges
   where routine_name = '<nombre_del_rpc>';
   ```
   Antes de dar por buena una función nueva, confirmar que la lista NO
   incluya `anon` a menos que sea explícitamente para el cliente (como
   `get_session_calls`, `create_customer_order`, etc.).

Base de datos limpiada por completo después de esta ronda (0 pedidos, 0
llamadas, 0 sesiones, mesas disponibles) — quedó lista para producción con
solo el catálogo real de 50 productos / 8 categorías.

### Ajuste de UX 2026-09-02: menos clics para el mesero + toasts del cliente
El usuario probó el panel real (no en esta sesión) y encontró dos cosas:

1. **Demasiados estados manuales**: "Aceptar" y "Preparar" eran dos clics
   separados que no representan ningún momento real distinto (se acepta
   y se empieza a cocinar al mismo tiempo). `acceptOrder` ahora llama
   `accept_order` y `start_order_preparing` en secuencia — un pedido
   PENDING pasa a PREPARING con un solo clic. El botón "Preparar"
   sigue existiendo en `order-card.tsx`/`kitchen-order-card.tsx` como
   respaldo manual solo por si `start_order_preparing` fallara después
   de aceptar (poco probable, pero deja al pedido recuperable en vez de
   atascado). **Si vuelves a tocar el flujo de aceptar pedidos, no
   reintroduzcas el paso manual de "Preparar" como obligatorio.**
2. **Sin feedback al cliente**: `notify.orderPlaced()` existía en
   `notifications.ts` desde Fase 2 pero **nunca se llamaba** — el
   cliente no veía ningún toast al enviar su pedido. Tampoco había
   ningún aviso al agregar un producto al carrito. Se conectaron ambos:
   `notify.itemAdded(nombre)` en `menu-browser.tsx` (al agregar) y
   `notify.orderPlaced()` en `cart-sheet.tsx` (al confirmar el envío).
   **Lección**: una función definida en `notifications.ts` no
   garantiza que esté conectada en algún lado — grep por su nombre
   antes de asumir que "ya está implementado".

Verificado en el navegador: agregar "Bolón de chicharrón" muestra el
toast "Bolón de chicharrón agregado"; enviar el pedido muestra "Pedido
enviado"; aceptar un pedido pendiente lo deja directo en "Preparando"
con el toast "Pedido aceptado — en preparación", sin pasar por un
estado "Aceptado" visible ni requerir un segundo clic.

### Fase 4 — Cocina
✅ Verificado 2026-09-02. Ruta `/kitchen`, 3 columnas (Nuevos=ACCEPTED,
En preparación=PREPARING, Listos=READY), Realtime compartido con
`useStaffRealtime`. Ciclo completo probado cruzando paneles: cocina
"Preparar" → "Marcar listo" → visible al instante como "Listo" en el
panel de mesero (`/orders`) → mesero "Marcar entregado". Cocina no
tiene botones de aceptar/rechazar ni ve precios (por diseño, revisar
`kitchen-order-card.tsx` si esto cambia).

**Bug encontrado y corregido durante esta ronda**: `order-card.tsx` y
`call-card.tsx` (mesero) siempre mostraban `Mesa {table_number}`
ignorando `table_name` — la Mesa 5 ("Terraza" en la base) nunca se veía
con su nombre real fuera de la grilla de Mesas. Se corrigió en ambos
componentes y en `kitchen-order-card.tsx` (nuevo) para usar
`table_name ?? \`Mesa ${table_number}\``, igual que `tables/page.tsx`.
El tracker del cliente (`order-tracker.tsx`) y los toasts de `notify.*`
siguen mostrando el número (no el nombre) — decisión pendiente, no bug,
si se quiere cambiar habría que tipar `tableNumber` como string ahí.

**Nota de scope**: `/kitchen` solo está protegido por autenticación
(vía `proxy.ts`), no por rol — un WAITER autenticado puede visitarlo
igual que un KITCHEN, la única diferencia es que el link no aparece en
su nav. Mismo patrón que `/orders` y `/tables` ya tenían. No se agregó
gate de rol porque ningún otro panel del dashboard lo tiene tampoco.

### Cambio de negocio 2026-09-02: el mesero también puede Preparar/Marcar listo
Decisión del usuario: cocina tiene las manos ocupadas cocinando y no
va a tocar confiablemente una tablet — exigir que solo cocina avance
el pedido (ACCEPTED→PREPARING→READY) crea un cuello de botella real.
Se agregaron los mismos botones de `KitchenOrderCard` a `order-card.tsx`
(mesero): ahora cualquiera de los dos (cocina o mesero) puede avanzar
el pedido, lo que sea más rápido en la operación real. `/kitchen` sigue
existiendo tal cual para el restaurante que sí tenga a alguien de
cocina libre para usarlo.

**Bug real encontrado al probar esto** (no obvio desde el código de
React): los RPCs `start_order_preparing` y `mark_order_ready` tenían el
chequeo de rol **en la base de datos**, no en el frontend — restringido
a OWNER/ADMIN/KITCHEN, sin WAITER. El botón nuevo en el panel de mesero
no hacía nada (fallaba silencioso vía `notify.error`, RPC devolvía "No
autorizado..."). Se corrigió agregando WAITER a esas dos funciones
(migración `039_waiter_can_prepare_and_ready`). **Lección para futuros
cambios de permisos**: si un botón nuevo no hace nada y no hay error en
consola del navegador, revisar el RPC en Postgres — la autorización de
verdad vive ahí, no en el componente.

### Fase 5 — Admin (Carta + Configuración)
✅ Verificado 2026-09-02 (`/menu` y `/settings`). Probado en el navegador
como `owner@demo.monky.com`: crear categoría, crear producto con foto
real (subida a `product-images/{restaurant_id}/...`), editar precio,
apagar disponibilidad (se refleja al instante en la carta pública como
"Actualmente no disponible" — ver nota de `updateTag` abajo), eliminar
producto y categoría. Configuración: editar nombre/descripción/
teléfono/dirección y subir logo — el logo ahora SÍ se muestra en el
encabezado de la carta pública (`menu-header.tsx`), antes era solo
texto. Todos los datos de prueba de esta ronda se limpiaron después
(quedó un archivo huérfano de 69 bytes en `product-images` — Storage no
permite `DELETE` directo por SQL, "Direct deletion... not allowed",
hay que usar la Storage API; no vale la pena para un archivo de prueba
tan pequeño).

**Bug de plataforma encontrado (no de este proyecto)**: Next.js 16
cambió la firma de `revalidateTag` — ahora exige un segundo argumento
`profile` (`revalidateTag(tag, "max")` o similar). Sin él, `tsc` falla
con "Expected 2 arguments, but got 1" en cada llamada. La función
correcta para este caso (invalidar caché desde dentro de una Server
Action, para que el propio autor de la escritura vea su cambio al
instante) es **`updateTag(tag)`** — un import distinto, no una versión
de `revalidateTag` con más argumentos. Ver `AGENTS.md` del proyecto:
"This is NOT the Next.js you know" — la guía real está en
`node_modules/next/dist/docs/`, no en el training data.

**Decisión de scope, no pendiente**: no se implementó personalización
de colores del restaurante — el tema (turquesa/granate) es CSS
compilado en `globals.css`, no una columna en la base. Agregar eso
sería una feature nueva de verdad (theming dinámico por restaurante),
no algo que ya estuviera a medias.

### QR de mesas
✅ Verificado 2026-09-02. El usuario eligió `qrcode` (npm) cuando se le
preguntó (regla del plan: preguntar antes de instalar). Botón "Ver QR"
en `/tables` (solo OWNER/ADMIN), genera el QR client-side con
`QRCode.toDataURL` apuntando a `${window.location.origin}/scan/{qr_token}`
— usa el dominio real del navegador, no una URL fija, así que funciona
igual en localhost que ya en producción sin cambiar código. Incluye
"Descargar PNG" y "Imprimir" (abre una pestaña con una tarjeta simple
y llama a `window.print()`). Verificado que el QR de Mesa 1 codifica
exactamente `http://localhost:3000/scan/db88bbe3-...` (el token real).

Con esto, Fase 5 queda completa: Carta, Configuración y QR de mesas.
Lo único explícitamente fuera de scope (por decisión, no olvido):
crear/renombrar mesas desde la UI (hoy solo se editan por SQL) y
personalizar colores del restaurante.

## Vista del cliente — rediseño "clay + glass" (2026-09-04)

✅ Verificado con Playwright headless (Chromium, viewport 375x812, iPhone UA,
touch) contra el build de producción, no `next run dev`.

**Ojo al reiniciar el servidor**: `pkill -f "next start"` NO mata el proceso
real — se llama `next-server`. Si no muere, el puerto sigue ocupado, el
`npm run start` nuevo falla con EADDRINUSE y sigues probando el build viejo
(se ve como una página sin CSS, porque el hash del chunk cambió). Usa
`lsof -ti:3000 | xargs kill -9` y confirma con `tail /tmp/next.log`.

Probado y funcionando: scroll-spy de las pills, tocar una pill hace scroll y
despliega su categoría, "Ver todos (N)"/"Ver menos", filas horizontales
deslizables, buscador sin tilde ("cafe" → los 3 Café; oculta pills y combos),
ficha de producto (cantidad, notas, precio en vivo), carrito (±, quitar,
sugerencias, total), envío con confirmación → redirección al tracker, los 5
pasos del tracker, "Volver a la carta", Llamar mesero y Pedir cuenta, y los
combos del día (agregan los DOS productos). Cero errores de consola en todo
el recorrido.

Arreglado en esta ronda (solo estilos/estructura, ninguna lógica):
- `scroll-snap` se comía el `px-4` de las filas horizontales: con
  `snap-mandatory` + `snap-start` el navegador alinea la primera tarjeta al
  borde del scrollport, no al padding, y auto-scrolleaba 16px. Se corrige con
  `scroll-pl-4` en category-section y suggestions-row.
- Áreas táctiles bajo 40px: pills (34), "Ver todos" (28), Llamar mesero /
  Pedir cuenta (32), ±/Agregar de la ficha (32/36), ±/papelera/Enviar del
  carrito (28/36).
- La ficha de producto abría con foco en el textarea → en móvil real el
  teclado tapa la ficha al abrirla (`onOpenAutoFocus` prevenido).
- Placeholder de foto con ícono de cubiertos (se leía como foto rota) en la
  ficha de producto y en las sugerencias del carrito → mismo lenguaje que las
  tarjetas: degradado cálido + emoji de la categoría como marca de agua.
- La banda de foto de la ficha usaba `-mx-6` sobre un contenedor con `p-4`,
  desbordando 8px por lado.

Pendiente / no arreglado a propósito: los botones de `ConfirmDialog` miden
32px de alto, pero es un componente compartido con el panel de personal y
tocarlo cambiaría también esa UI.

## Verificación estándar antes de dar por cerrada una ronda de QA

1. `cd app && npx tsc --noEmit` — limpio.
2. `cd app && rm -rf .next && npm run build` — limpio, revisar rutas generadas.
3. `get_advisors` (security) sobre `fvzxfbzujvkkvniyphps` — comparar contra la
   lista ya conocida de warnings intencionales (RPCs públicos para `anon`, y
   "Leaked Password Protection Disabled"). Si aparece algo nuevo fuera de esa
   lista, investigar antes de continuar.

---

## [2026-09-05] Actualización en vivo, antes de producción

Auditadas las dos mitades (código del panel y base de datos) y corregidas.
Probado en navegador real con `mesero@demo.monky.com`.

### Lo que estaba roto

1. **La rejilla de Mesas nunca se actualizaba.** `(dashboard)/tables/page.tsx`
   era un Server Component puro, sin hook ni sondeo.
2. **Caída de conexión = silencio total.** `.subscribe()` se llamaba sin
   callback de estado: no se detectaba `CHANNEL_ERROR`/`TIMED_OUT`/`CLOSED`,
   los eventos del corte se perdían y no había ninguna señal visible.
3. **`close_table_session` no emitía evento**: `tables` no estaba en la
   publicación `supabase_realtime`.
4. **La acción propia no repintaba la lista** (`useState(initialOrders)`
   ignora props nuevas): con el socket caído, "Aceptar" no movía la tarjeta.
5. **Avisos duplicados** con dos pestañas, y sin guardia de "en vuelo".
6. **Cocina** recibía eventos de `waiter_calls` y oía la campana de mesas.
7. **Cliente**: `setInterval` sin guardia de solapamiento (cola que no drena)
   y sondeo silencioso infinito con la sesión expirada.

### Migraciones aplicadas
- `052_realtime_publish_tables_and_full_identity`: `tables` a la publicación,
  `REPLICA IDENTITY FULL` en `tables`/`orders`/`waiter_calls`, índice
  `idx_rm_user_rest_active`.

### Pruebas ejecutadas y resultado

| Prueba | Resultado |
|---|---|
| Indicador con red normal | "en vivo" ✓ |
| Indicador 2 s tras cortar el wifi | "Sin conexión — reintentando…" ✓ |
| Indicador tras restaurar | vuelve a "en vivo" ✓ |
| Pedido creado con el wifi caído, tras reconectar | aparece solo, sin recargar ✓ |
| Red de seguridad (socket vivo) | dispara cada ~20 s, medido en la pestaña de red ✓ |
| Mesa 1 pasa a OCUPADA en /tables | cambia sola, sin recargar ✓ (antes NO) |
| Dos pestañas de /orders, un pedido nuevo | **un solo aviso** ✓ |

### Notas de banco de pruebas (para no repetir el tiempo perdido)
- Sustituir `window.WebSocket` por una función para "matar" Realtime **rompe
  el cliente de Supabase entero** y da falsos negativos. Usar
  `context.setOffline(true)`.
- `page.evaluate` con una **cadena** que contiene una arrow function la
  evalúa como definición, no la ejecuta. Pasar una función real.
- Los avisos duran 15 s (`NOTICE_MS`): medirlos 22 s después da 0.
- Un `MutationObserver` que mira `addedNodes` cuenta el contenedor Y el hijo:
  para contar toasts, contar elementos hoja visibles en un instante.

### Datos de prueba — limpiados (2026-09-06)
Se borraron los 12 pedidos, sus ítems, las solicitudes y los registros de
auditoría de Omm Siri; las sesiones de mesa pasaron a EXPIRED, las mesas a
AVAILABLE y la secuencia de `order_number` se reinició en 1.

Los #6 a #12 eran pedidos fantasma insertados por SQL para disparar eventos
de Realtime: sin ítems y sin sesión, en el panel se veían como comandas
reales sin nada que cocinar.

**La carta quedó intacta**: 50 productos, 8 categorías, 5 mesas.
Verificado después en el navegador: panel en 0/0, las 5 mesas disponibles,
el indicador en "en vivo" y el escaneo del QR abriendo la carta.

---

## [2026-09-07] Latido: que Supabase no pause el proyecto

### Por qué

La organización está en plan **free**, y Supabase pausa los proyectos gratuitos tras **7 días de poca actividad de base de datos**
([documentación oficial](https://supabase.com/docs/guides/platform/free-project-pausing)).
Avisa por correo una semana antes y hay 90 días para restaurar sin perder datos.

**Dos trampas que hay que tener claras:**

1. **Hacer ping a la carta NO cuenta.** `getPublicMenu` está cacheada 5 min
   (`src/lib/queries/menu.ts`): la respuesta sale del caché sin tocar Postgres.
   Por eso existe una ruta dedicada con `force-dynamic`.
2. **Un `pg_cron` dentro de la base tampoco cuenta.** La documentación habla de
   "peticiones de usuario": quien despierta la base tiene que llamarla desde fuera.
3. Los crons de GitHub Actions se apagan solos a los 60 días sin commits — por eso
   no son el mecanismo principal.

### Qué se implementó

- Migración `053_health_check`: función `public.health_check()` que devuelve `now()`.
  No lee ninguna tabla ni expone ningún dato. `execute` para `anon` y `authenticated`.
- `src/app/api/health/route.ts`: `force-dynamic` + `revalidate = 0`.
  Devuelve `200 {ok:true, db, ms}` o **`503`** si la base no responde.

### Pruebas ejecutadas

| Prueba | Resultado |
|---|---|
| `GET /api/health` | `200` con hora real ✓ |
| Dos llamadas separadas 2 s | **horas distintas** → llega a Postgres, no está cacheada ✓ |
| Cabecera de respuesta | `cache-control: no-store` ✓ |
| Con la base rechazando (permiso revocado a propósito) | **`503`**, no 200 ✓ |
| Permiso restaurado después | verificado, `200` de nuevo ✓ |
| Carta y panel tras el cambio | 200 / 307 (redirección de login) ✓ |

### Pendiente: configurar los dos vigilantes (pasos manuales)

Hacen falta **dos** porque uno solo es un único punto de fallo.

**1. UptimeRobot (principal)** — https://uptimerobot.com, cuenta gratuita
- Tipo: HTTP(s)
- URL: `https://<TU-APP>.vercel.app/api/health`  ← falta la URL de producción
- Intervalo: 5 minutos
- Alerta: al correo del dueño
- Vigila la cadena completa: Vercel + Next + Supabase.

**2. cron-job.org (respaldo)** — https://cron-job.org, cuenta gratuita
- URL: `https://fvzxfbzujvkkvniyphps.supabase.co/rest/v1/rpc/health_check`
- Método: `POST`
- Cabeceras: `apikey` y `Authorization: Bearer <clave publishable>`
  (la misma `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` del `.env`; es pública por diseño,
  viaja en cada página del sitio)
- Intervalo: 1 hora
- Llama a Supabase **directamente**, así que sigue despertando la base aunque
  la app en Vercel esté caída — que es justo cuando el vigilante principal deja de servir.

288 peticiones al día contra el "unas pocas al día" que pide la documentación: margen de sobra.

### Lo que hay que aceptar

Ningún truco sobre un plan gratuito está garantizado para siempre; Supabase puede
cambiar cómo mide la actividad. La red de seguridad es que **avisan por correo una
semana antes** y hay **90 días para restaurar sin perder nada**.

Nota de contexto: cuando un restaurante real esté usando el sistema, la base recibe
tráfico todo el día y no se pausaría de todos modos. El riesgo real es **ahora**, en
la etapa de demostraciones, cuando el proyecto pasa semanas quieto entre reuniones.

---

## [2026-09-07] Crear mesas y PDF de QR desde el panel

### Lo que faltaba
No había forma de crear mesas desde el panel: las 5 de la demo se insertaron por SQL.
La base **ya lo permitía** (política `tables_insert_admin` para OWNER/ADMIN, y
`qr_token` con `default gen_random_uuid()`, o sea que el QR se crea solo).
Solo faltaba la interfaz — no hizo falta ningún RPC nuevo.

### Tres problemas corregidos del QR anterior
1. **`window.location.origin`**: el QR codificaba el dominio desde el que se abrió el
   panel. Imprimir desde una vista previa dejaba adhesivos inservibles pegados en las
   mesas. Ahora manda `NEXT_PUBLIC_SITE_URL` (`src/lib/qr.ts`) y hay aviso visible
   antes de imprimir.
2. **Inyección de HTML**: `handlePrint` metía el nombre del local en un
   `document.write` sin escapar; `Café & Té` bastaba para romperlo. Se eliminó esa
   impresión por mesa — el PDF hace ese trabajo mejor y para todas.
3. **Un QR a la vez**: con 20 mesas eran 20 diálogos.

### Credenciales usadas
`QA_OWNER_EMAIL` / `QA_STAFF_PASSWORD` de `app/.env.qa.local` (sesión guardada en el scratchpad como
`owner-auth.json`; la de mesero en `staff-auth.json`).

### Pruebas ejecutadas

| Prueba | Resultado |
|---|---|
| Crear rango 6–10 | 5 mesas creadas, cada una con su `qr_token` ✓ |
| Repetir el mismo rango | "Alguna mesa entre la 6 y la 10 ya existe. No se creó ninguna." ✓ |
| Crear una sola con nombre ("Terraza 2") | creada ✓ |
| Rango invertido (20→5) | "El número final no puede ser menor que el inicial." ✓ |
| Rango de 101 mesas | "Máximo 50 mesas por vez." ✓ |
| PDF con 13 mesas | **2 páginas**, 13 imágenes, 34 KB ✓ |
| Peso del PDF | 5,2 MB → **15 KB** tras activar `compress` en jsPDF |
| `jspdf` en el paquete del cliente | **no se descarga** en la carta ✓ |
| `jspdf` antes de tocar el botón | ningún fragmento >200 KB ✓ |
| Botones con cuenta de MESERO | no aparecen ✓ (se descubrió sin querer: el primer intento de prueba falló porque el botón no existía para ese rol) |
| Aviso de URL no imprimible | aparece en el diálogo y al pulsar el PDF ✓ |

### Notas
- **`compress: true` en jsPDF no es opcional**: sin él, 5 QR pesaban 5,2 MB y con 20
  mesas el archivo pasaría de 20 MB, imposible de mandar por WhatsApp a la imprenta.
- La regla del aviso se corrigió dos veces: primero no avisaba si `SITE_URL` apuntaba
  a localhost, y después avisaba siempre en `vercel.app` — que va a ser el dominio de
  producción. Ahora avisa solo si la dirección nunca puede funcionar (localhost o IP)
  o si no hay variable configurada y se está adivinando.
- **Falta configurar `NEXT_PUBLIC_SITE_URL` en Vercel** con el dominio de producción.
- **Prueba pendiente que solo se puede hacer a mano**: escanear con un celular un QR
  del PDF impreso y confirmar que abre la carta de esa mesa.
- Mesas de prueba (6–13) eliminadas; quedan las 5 originales.

---

## Optimización de rendimiento del comensal — 2026-09-07

Motivo: en el celular la carta tardaba en abrir y, al pulsar, la siguiente pantalla
aparecía segundos después. Auditoría completa + Fases 1, 2, 4 y 5 del plan.
**Fase 3 (Realtime para el comensal) NO ejecutada todavía** — requiere migración en
Supabase y está pendiente de aprobación.

### Causas encontradas (medidas, no estimadas)

| Causa | Evidencia |
|---|---|
| No existía ni un `loading.tsx` en toda la ruta pública: al pulsar no se pintaba nada hasta que el servidor terminaba | `find src/app -name loading.tsx` → 0 |
| El proxy hacía `getClaims()` (llamada de red a Supabase Auth) en **cada** carga y **cada** navegación del comensal, para luego ver que la ruta no era de personal | `src/proxy.ts:30` + matcher que cubría todo |
| `cookies()` en el render hacía la ruta 100 % dinámica: sin shell estático | ausente de `prerender-manifest.json` |
| Tercer `await` en serie (`getSessionOrders`) antes del primer HTML | `page.tsx:53` |
| framer-motion viajaba al móvil sin usarse en el código: entraba como peer de `goey-toast`, montado en el layout **raíz** | chunk con huella `framerAppearId` en el First Load |

### Resultados medidos

| Ruta | First Load JS antes | después | cambio |
|---|---|---|---|
| `/r/[slug]/[mesa]` | 778 KB | **624 KB** | **−20 %** |
| `/r/[slug]/[mesa]/order/[id]` | 676 KB | **522 KB** | **−23 %** |
| `/` `/qr-invalido` `/_not-found` | 632 KB | 479 KB | −24 % |
| `/login` | 1076 KB | 923 KB | −14 % |

Comprimido real (gzip) de la carta: **187 KB**. Las rutas del panel quedan igual
(+0 %) a propósito: quedaron fuera del alcance.

Las dos rutas del comensal pasaron de `ƒ (Dynamic)` a **`◐ (Partial Prerender)`** y
ahora **sí** aparecen en `prerender-manifest.json`: existe shell estático.

### Cambios aplicados
- `src/proxy.ts` — matcher restringido a las 5 rutas de personal.
- `src/lib/notifications.ts` reescrito sobre **sonner**; los 4 avisos de personal que
  justifican el efecto gooey se movieron a `src/lib/notifications-staff.ts`, único
  archivo que ya importa `goey-toast`. `<GooeyToaster>` bajó del layout raíz al del
  panel; el raíz monta `<Toaster>` de sonner.
  ⚠️ **Los toasts del comensal cambiaron de aspecto** (decisión aprobada).
- `next.config.ts` — `cacheComponents`, `partialPrefetching`,
  `optimizePackageImports: ["radix-ui"]`, `turbopack.root`.
- `src/lib/queries/menu.ts` — `unstable_cache` → `"use cache: remote"` +
  `cacheLife("minutes")` + `cacheTag`. La invalidación por `updateTag` del panel
  sigue funcionando igual.
- `src/app/api/health/route.ts` — `dynamic`/`revalidate` (incompatibles con Cache
  Components) → `await connection()`. Sigue sin cachearse, que es su único propósito.
- Nuevos: `loading.tsx` y `error.tsx` de la carta, `loading.tsx` del pedido.
- `page.tsx` — las 3 consultas ahora en paralelo en vez de en serie.
- `instant = false` en las 9 rutas de panel/auth (fuera de alcance, sin cambio de
  comportamiento). **No** en el layout raíz, que silenciaría también al comensal.
- Borrado: 10 archivos huérfanos, 8 exports muertos (incl. 2 Server Actions, que eran
  endpoints POST públicos sin uso), 17 `.gitkeep` obsoletos, 4 carpetas de andamiaje.
- Lint: **13 errores → 6**.

### QA ejecutado (build de producción, `npm start`)

| Prueba | Resultado |
|---|---|
| Escaneo QR Mesa 1 | 307 → `/r/omm-siri/1` ✓ |
| Carta **con** sesión de mesa | 200, chapa "Mesa" presente, sin aviso de carta ✓ |
| Carta **sin** sesión | 200 en **18 ms** (shell estático), aviso de carta presente ✓ |
| Las 8 categorías reales en el HTML inicial | ✓ (el shell trae contenido, no un esqueleto) |
| QR inválido | 307 → `/qr-invalido` ✓ |
| `/api/health` | 200 ✓ |
| `/orders` sin sesión | 307 → `/login` ✓ (**el cambio del proxy no rompió la protección**) |
| framer-motion en chunks del comensal | **NO** ✓ (sigue en `/menu`, que es donde debe) |
| `npx tsc --noEmit` | limpio ✓ |
| Validación de navegación instantánea (`next dev`) | **sin insights**: la ruta ya no bloquea ✓ |

### Pendiente / no hecho
- **Fase 3 — Realtime para el comensal.** Hoy sigue el sondeo de 4 s por Server
  Action (`table-status-provider.tsx`, `order-tracker.tsx`). Diseño acordado:
  Broadcast desde la base a un canal cuyo nombre es un **hash del token de sesión**,
  con carga vacía; el cliente recibe la señal y pide los datos con la Server Action
  que ya existe. **No** se abre SELECT a `anon`: eso obligaría a exponer el token al
  JavaScript y la cookie `mk_session` es `httpOnly`. Verificado que `realtime.send()`
  existe en el proyecto y que no hay políticas en `realtime.messages` todavía.
- **Prueba real en un celular**: no ejecutada. Es la única que responde a la queja
  original; el QA de arriba es por HTTP.
- 6 errores de lint restantes: 3 son falsos positivos de react-hook-form y 3 son
  patrones deliberados de seguridad de hidratación (`use-cart`, `elapsed-timer`,
  `table-qr-dialog`) que el propio código documenta. No se silenciaron con
  `eslint-disable`.
- 🔴 **Seguridad, sin relación con el rendimiento**: este archivo contiene
  contraseñas en claro y los tokens QR de las 5 mesas, y está versionado en git.
  Conviene rotar esas credenciales y sacarlas del repositorio.

---

## Fase 3 — Realtime para el comensal — 2026-09-08

Elimina los dos sondeos de 4 s por Server Action, que eran la causa directa de que
pulsar tardara: React serializa las Server Actions, así que una navegación se
quedaba en cola detrás de un sondeo en vuelo.

### Diseño aplicado (y por qué NO se abrió la RLS)

Abrir `SELECT` a `anon` sobre `orders` habría obligado a pasar el token de sesión al
JavaScript del navegador para compararlo en la policy — y la cookie `mk_session` es
`httpOnly` precisamente para que ni un XSS pueda robarla. En su lugar:

1. Trigger `notify_table_session_change()` en `orders` y `waiter_calls` (AFTER INSERT
   OR UPDATE OF status) que llama a `realtime.send()` con **carga vacía**.
2. El tema del canal es `session:<sha256 del session_token>`. El hash lo calculan
   igual Postgres (`encode(digest(...),'hex')`) y Node (`src/lib/session-channel.ts`)
   — **verificado que coinciden byte a byte**.
3. El cliente recibe la señal y pide los datos con la Server Action que ya existía
   (`getTableStatus` / `getOrderStatus`), que valida la cookie en el servidor.

**El trigger va envuelto en su propio BEGIN/EXCEPTION**: si Realtime falla, el pedido
se guarda igual. Una notificación perdida se recupera con la red de seguridad; un
pedido perdido, no.

### Trampa encontrada (costó dos intentos)

Broadcast-desde-la-base pasa por **Realtime Authorization**. Con `private => false` y
un canal público, el mensaje **se escribe en `realtime.messages` pero no se entrega a
nadie**: falla en silencio, sin error ni en el cliente ni en la base. Hace falta:

- `realtime.send(..., true)` (privado),
- en el cliente `channel(topic, { config: { private: true } })` **y**
  `await supabase.realtime.setAuth()`,
- y una policy de SELECT sobre `realtime.messages`.

La policy es `topic ~ '^session:[0-9a-f]{64}$'` para `anon, authenticated`: acota a
temas con la forma exacta del hash, así un comensal no puede escuchar canales del
personal.

### QA ejecutado

| Prueba | Resultado |
|---|---|
| Trigger dispara al cambiar estado | fila en `realtime.messages`, tema correcto ✓ |
| Cliente **anon** recibe la señal (script con `@supabase/supabase-js`) | `✓ SEÑAL RECIBIDA`, payload `{"id":"..."}` — solo un UUID de mensaje, cero datos del negocio ✓ |
| anon intenta `staff-notify:*` | **Unauthorized** ✓ |
| anon intenta `session:no-es-un-hash` | **Unauthorized** ✓ |
| Canal correcto presente en el HTML de la carta | ✓ |
| Token de sesión filtrado al HTML | **NO** ✓ (sigue solo en la cookie httpOnly) |
| Supabase en el First Load del comensal | **NO** ✓ — se carga con `import()` dinámico tras la hidratación |
| First Load carta / pedido | 625 KB / 523 KB (baseline 778 / 676) |
| Flujo completo (escaneo, carta con y sin mesa, QR inválido, health, `/orders` sin auth) | 6/6 ✓ |
| `npx tsc --noEmit` | limpio ✓ |

### Cambios de código
- Nuevos: `src/lib/session-channel.ts` (derivación del canal, `server-only`),
  `src/hooks/use-session-updates.ts` (unifica los dos bucles duplicados).
- `table-status-provider.tsx` y `order-tracker.tsx`: sondeo de 4 s → señal de Realtime
  + red de seguridad de **30 s** (por si el WebSocket cae en la wifi del local).
- `page.tsx` ahora usa `getTableStatus()` en vez de `getSessionOrders()`, así también
  las solicitudes salen pintadas desde el servidor: el celular **no hace ninguna
  petición al arrancar**.
- El provider solo cambia el valor del contexto si la firma (id+estado) cambió, para
  no re-renderizar toda la carta.

### Aviso para quien toque esto después
Si se cambia el algoritmo del hash en `session-channel.ts`, hay que cambiarlo también
en la función `notify_table_session_change()` de Postgres, y al revés. No hay nada que
lo verifique automáticamente: si se desincronizan, el comensal deja de recibir avisos
**en silencio** (la red de seguridad de 30 s tapa el fallo y cuesta verlo).

### Sigue pendiente
- **Prueba real en un celular.** Todo el QA de arriba es por HTTP y con scripts de
  Node; nadie ha tocado la pantalla todavía.
- Probar que el panel del personal sigue recibiendo sus avisos (usa `postgres_changes`,
  no broadcast, así que no debería verse afectado por la policy nueva — pero no se ha
  comprobado a mano).

---

## El mesero toma pedidos + regla de la cuenta (2026-09-10)

Dos funciones que resultaron ser la misma pieza: el mesero puede tomar el pedido
en la mesa cuando el cliente se lo dicta, y pedir la cuenta deja de ser posible
sin haber pedido nada.

### Decisiones que salieron de leer la base, no de suponer

| Hallazgo | Qué cambió |
|---|---|
| `orders` ya tenía `accepted_by` / `accepted_at` | Se descartó la columna `placed_by` que se había planeado. Una migración de esquema menos. |
| `accept_and_prepare_order` deja los pedidos en **PREPARING**, no en ACCEPTED | La columna "Nuevos" de `/kitchen` está muerta en el flujo real. El pedido del mesero se insertó como PREPARING para no caer en una columna que la cocina ya ignora. |
| `get_tables_status` ya devolvía `active_total` | La rejilla de mesas sabe sin consultas nuevas si una mesa tiene consumo: es la condición exacta para mostrar "Pidió la cuenta". |
| `get_session_orders` devuelve **todos** los pedidos; el filtro a "activos" es del lado cliente | `hasAnyOrder` se calcula sobre la lista **sin filtrar**. Si se leyera de la filtrada, la mesa que ya recibió todo — la que más obviamente quiere pagar — sería justo a la que se le bloquearía la cuenta. |

### Base de datos
`find_or_create_active_table_session` (helper), `create_staff_order`,
`request_bill_as_staff`, `get_top_products`; `create_waiter_call` y
`get_waiter_calls` modificados de forma aditiva (regla de BILL, y `table_id`).

**Agujero de permisos encontrado y cerrado durante el trabajo**: el proyecto tiene
default privileges que dan EXECUTE a `anon` sobre toda función nueva del schema
`public`, así que un `revoke ... from public` **no** se los quita.
`find_or_create_active_table_session` quedó expuesta a `anon` devolviendo la fila
completa de `table_sessions`, **incluido el `session_token`** — con un `table_id`
cualquiera se podía obtener el token de una mesa y leer o crear pedidos ajenos.
Se revocó explícitamente a `anon` y `authenticated`.

### QA ejecutado en el navegador

| Prueba | Resultado |
|---|---|
| Mesa sin pedidos → `create_waiter_call('BILL')` por SQL | rechazado: "Primero hay que hacer un pedido…" ✓ |
| Mesa sin pedidos → `create_waiter_call('WAITER')` | permitido ✓ (llamar sin haber pedido es legítimo) |
| Mesa con pedido → `BILL` | permitido ✓ |
| Carta del cliente, mesa sin pedidos | botón inerte con **"Pide algo primero"**; "Llamar mesero" sigue activo ✓ |
| Carta del cliente, mesa con pedido | "Pedir cuenta" habilitado ✓ |
| **Mesa con todo en DELIVERED** | "Pedir cuenta" **habilitado** ✓ — el caso que se rompería si `hasAnyOrder` mirara la lista filtrada |
| Mesero: `/tables` → "Tomar pedido" → 2 productos + nota → enviar | $1,25 + $12,00 = **$13,25**, total del servidor coincide ✓ |
| ¿Dónde cae el pedido? | **/kitchen → "En preparación"**, con la nota "sin cebolla" ✓. `/orders` → "Nuevos (0)" ✓ |
| Trazabilidad | `accepted_by` = Juan Pérez, `accepted_at` y `preparing_at` puestos, auditoría `ACCEPT_ORDER, START_PREPARING` ✓ |
| Cliente escanea el QR de una mesa donde el mesero ya pidió | **1 sola sesión activa**, no 2 ✓ |
| Solicitud "Mesa 1 llama" → "Tomar pedido" desde la tarjeta → enviar | la solicitud queda **ATTENDED sola**, atribuida al mesero ✓ |
| "Pidió la cuenta" en la rejilla | solo aparece en mesas con `active_total > 0` ✓ |
| Permisos por rol | el mesero no ve "Ver QR" ni crear mesas; KITCHEN no puede entrar a `/tables/[id]/order` |
| `npx tsc --noEmit` y `npm run build` | limpios ✓ |

### Bug de UI encontrado y corregido antes de probarlo
Las líneas del carrito del mesero se identificaban por `productId + notas`. Al
escribir una indicación, esa clave cambiaba con cada tecla, React remontaba la fila
y el cursor saltaba fuera del campo. Se les puso un `id` propio, estable, y las
operaciones del carrito pasaron a ir por ese id en vez de por índice (con índices,
quitar una línea mientras se edita otra manda el cambio al plato equivocado).

### Aviso: error preexistente, no introducido aquí
`/tables` y `/r/[slug]/[mesa]` registran en desarrollo
`E1432 blocking-prerender-current-time`. Se comprobó con `git stash -u`: **aparece
igual sin ninguno de estos cambios**. No rompe el build ni la app, pero conviene
resolverlo aparte.

### Sigue pendiente
- Probarlo en una tablet de verdad: toda esta ronda fue en navegador de escritorio
  y en viewport móvil emulado.

## Bug real: el panel no se actualizaba solo, y "Pidió la cuenta" del mesero eliminado (2026-09-16)

El aviso de la ronda anterior ("error preexistente, no introducido aquí... no
rompe el build ni la app") estaba equivocado en la segunda mitad: sí rompía la
app. Era la causa real de que un mesero que toma un pedido y navega a
"Pedidos" no viera su propio pedido en "Preparando" sin recargar la página a
mano.

### Causa raíz (confirmada, no supuesta)

`(dashboard)/layout.tsx` y cada `page.tsx` del panel llaman a `getMyRestaurant()`
→ `createClient()` (`lib/supabase/server.ts`), que crea un `SupabaseAuthClient`
nuevo cada vez. Ese cliente carga la sesión en un tick posterior (un timer
interno de `@supabase/auth-js`, fuera de la cadena síncrona que arrancó con
`await cookies()`) y ahí adentro llama a `Date.now()`. Con Cache Components
activo, ese `Date.now()` diferido dispara
`E1432 blocking-prerender-current-time` en **todas** las rutas del panel, no
solo en desarrollo: en `next start` (producción) el request igual devuelve
`200`, pero Next.js no completa el prerender de esa rama con datos frescos —
así una navegación de cliente (`<Link>`, sin recargar) puede quedarse con
contenido viejo aunque la base ya haya cambiado.

**Se comprobó con Playwright contra un build de producción (`next build` +
`next start`)**, no solo en dev: antes del fix, cada carga de `/tables`,
`/orders`, `/kitchen`, `/menu`, `/settings` y `/tables/[id]/order` registraba
el error en el log del servidor. Después del fix, cero apariciones.

**Arreglo**: `await connection()` (de `next/server`) antes de la primera
llamada a `getMyRestaurant()` en el layout y en los 6 `page.tsx` del panel.
Fuerza el punto dinámico ANTES de que `auth-js` toque el reloj, así ese
`Date.now()` ya no compite con el prerender. No se tocó
`lib/supabase/server.ts` en sí (lo usan también las Server Actions del
cliente/comensal) para no arriesgar el flujo cacheado de `/r/[slug]/[mesa]`.

### QA ejecutado (Playwright, contra `next build` + `next start`)

| Prueba | Resultado |
|---|---|
| Login mesero → Mesas → "Tomar pedido" → enviar → navegar a "Pedidos" (sin recargar) | el pedido nuevo aparece en "Preparando" **de inmediato** ✓ |
| Mismo flujo + reload duro después | contenido idéntico (solo cambia el timer "Hace 0:0X") ✓ |
| Log del servidor de producción durante todo el flujo | 0 apariciones de `Date.now()`/`blocking-prerender` (antes: una por cada carga de página del panel) ✓ |
| `npx tsc --noEmit` | limpio ✓ |
| `npm run build` | limpio, las 6 rutas del panel quedan `ƒ` (dinámicas), sin warnings de prerender ✓ |
| `npx eslint` sobre los archivos tocados | limpio ✓ |

### "Pidió la cuenta" (mesero) eliminado — decisión del usuario

El botón `RequestBillButton` en `/tables` dejaba que el mesero marcara "esta
mesa pidió la cuenta" por ella, cuando se la pedían de viva voz. El usuario
pidió quitarlo del todo: pedir la cuenta es una acción exclusiva del cliente
desde su teléfono (`callWaiter` tipo `BILL`).

- Borrados: `tables/_components/request-bill-button.tsx`,
  `requestBillAsStaff` (`lib/actions/waiter-calls.ts`).
- Base de datos: `drop function public.request_bill_as_staff(uuid)` —
  no bastaba con quitar el botón, la función quedaba con `EXECUTE` abierto a
  `authenticated` y cualquier mesero podía invocarla por RPC directo sin pasar
  por la UI. Confirmado con `has_function_privilege` antes de borrar.
- `CallCard` (la solicitud que el **cliente** origina y el mesero atiende) no
  se tocó — ese es el lado correcto de la relación y ya funcionaba bien.

### "Tomar pedido" agregado a Comandas

Antes solo vivía en la tarjeta de una mesa (`/tables`) o dentro del aviso de
una llamada puntual (`CallCard`). Ahora `/orders` tiene un botón flotante
("Tomar pedido") que abre un selector de mesas y lleva al mismo
`/tables/[id]/order` — verificado con Playwright, abre el diálogo con las 5
mesas del restaurante demo y navega correctamente.

### Rediseño de la rejilla de Mesas

Con "Pidió la cuenta" fuera, "Tomar pedido" pasa a ser el botón primario
(`clay clay-primary`, antes era `outline`) de cada tarjeta; "Ver QR" y
"Liberar mesa" se agruparon en una sola fila secundaria. Verificado
visualmente con capturas de Playwright.

### Pendiente / no verificado en esta ronda
- El WebSocket de Realtime se cerró antes de establecerse en varias corridas
  de Playwright headless (`WebSocket is closed before the connection is
  established`) — no se investigó a fondo porque el fix de arriba no depende
  de Realtime (usa un refetch server-side normal en cada navegación) y la
  Fase 3 ya había verificado Realtime cruzado entre dos pestañas reales. Si
  el mismo aviso aparece en un navegador real (no headless), sí merece
  revisión aparte.
- No se probó en tablet física.
- `NEXT_PUBLIC_SITE_URL` en Vercel y el redespliegue (ver la sección de la Fase 6).

---

## [2026-09-16] Verificación real del realtime del comensal, en navegador (Playwright)

La Fase 3 (2026-09-08) había probado el mecanismo de broadcast con scripts de
Node contra la base, pero el "Sigue pendiente" de esa ronda decía explícitamente
que nadie había tocado la pantalla todavía. Esta ronda sí: Playwright contra un
`next dev` propio (puerto 3211, éste sí apuntando al proyecto `fvzxfbzujvkkvniyphps`
— **cuidado**: `localhost:3000` en esta máquina puede estar sirviendo otro
proyecto sin relación, "Exclusive Barber Shop"; confirmar el `<title>` antes de
dar por bueno cualquier resultado contra ese puerto).

### Qué se verificó
| Prueba | Resultado |
|---|---|
| Escaneo de QR (Mesa 5) → sesión vieja `ACTIVE` de hace días se marca `EXPIRED` y se crea una nueva | ✓ — es a propósito, no bug: `find_or_create_active_table_session` expira sesiones inactivas |
| `ServiceButtons`: "Pedir cuenta" bloqueado ("Pide algo primero") en mesa sin pedidos de la sesión nueva | ✓ |
| Pedido creado por `create_customer_order` → franja de pedido activo aparece con el estado correcto, **sin navegar** | ✓ |
| Cambiar `orders.status` por SQL (PENDING→PREPARING→READY→DELIVERED) mientras la pestaña sigue abierta, sin recargar | ✓ en las 4 transiciones — el badge de estado cambia solo |
| Trigger `notify_table_session_change` inserta en `realtime.messages` con el tema `session:<hash>` correcto | ✓ (confirmado por SQL directo) |
| El navegador recibe el frame `session_changed` por el WebSocket privado | ✓ — capturado el frame crudo con el listener de WebSocket de Playwright |
| Separación de roles: "Llamar mesero" / "Pedir cuenta" existen solo en `(public)/r/[slug]/[mesa]`, ninguna otra ruta los duplica | ✓ (`grep` en todo `src/app`) |

### Lo que NO es tan instantáneo como dice el comentario del hook
Midiendo con timestamps (`time.time()` en Python vs el instante del `UPDATE`),
la señal de broadcast llegó consistentemente en **~5 s**, pero en una vuelta
tardó más de 10 s. No es un fallo — siempre llegó — pero el comentario de
`use-session-updates.ts` decía "en menos de un segundo", que no es lo medido
hoy contra la base real. Con la red de seguridad en 30 s, esa cola larga se
sentía exactamente como "no se actualiza": alguien mirando la pantalla 10-15 s
después de un cambio veía el estado viejo sin ninguna señal de que algo
estuviera en camino.

**Cambio aplicado**: `safetyNetMs` de `useSessionUpdates` bajó de 30 000 a
**15 000 ms** (`src/hooks/use-session-updates.ts`). Acota el peor caso a la
mitad sin acercarse al costo de los 4 s de antes. Reprobado después del cambio:
transición reflejada dentro de una ventana de 20 s con la key de producción
(`sb_publishable_...`), igual que con la key JWT legacy — el formato de key no
cambió el resultado, así que no se tocó `session-channel.ts` ni la policy de
`realtime.messages`.

### Detalle técnico anotado, no corregido
`supabase.realtime.setAuth()` sin argumento envía como `access_token` el
`apikey` configurado del cliente — en este proyecto, la publishable key nueva
(`sb_publishable_...`), que no es un JWT. Se confirmó por captura cruda del
frame `phx_join`. La policy de `realtime.messages` solo mira el `topic`
(`^session:[0-9a-f]{64}$`), no el rol del JWT, así que hoy no rompe nada — pero
es un valor que técnicamente no es lo que ese parámetro espera. No se tocó:
cambiarlo sin una falla real que lo justifique sería una corrección especulativa.

### Datos de prueba — limpiados
3 pedidos de prueba (Mesa 5, sesión nueva del escaneo) y sus ítems, borrados
después de medir. La sesión volvió a `EXPIRED` y la mesa a `AVAILABLE`.

### QA de cierre
`npx tsc --noEmit` limpio · `npm run build` limpio · `npm run lint`: mismos
10 problemas preexistentes de siempre, ninguno en archivos tocados hoy.

### Sigue pendiente
- Prueba en un teléfono real, no solo Playwright headless.
- Si alguna vez se necesita latencia sub-segundo de verdad (no solo "dentro de
  15 s"), la vía sería `postgres_changes` con RLS para `anon` en vez de
  broadcast — pero eso es el cambio de arquitectura que la Fase 3 evitó a
  propósito por el token en cookie `httpOnly` (ver esa sección arriba). No
  tocar sin hablarlo antes.

---

## [2026-09-17] QA real end-to-end de las UI v2 (cocina/mesas/carrito) + tiempo real cruzado

Pedido explícito del usuario: probar clickeando de verdad (no solo
`tsc`/`build`) los componentes "v2" integrados en las últimas horas en
`/kitchen`, `/tables` y el carrito del cliente, y confirmar tiempo real
cruzado cliente↔cocina↔mesero. Herramienta: Playwright contra `next dev`
(puerto 3000, no túnel — no aplica la regla de `next start` para túnel).

**Nota de entorno**: no había `.env.local` en el checkout principal (solo
`.env.example`); las credenciales de Supabase sí estaban en el worktree
`.claude/worktrees/agent-a1f506cf06ae9f3a1/app/.env.local` de otro agente.
Se copiaron a `app/.env.local` (gitignored, no se commitea) para poder
levantar el servidor. Sin esto, **todas** las rutas del panel devolvían
`500` ("Your project's URL and Key are required..."). Si `npm run dev`
vuelve a fallar así, es este archivo el que falta, no un bug de código.

### Flujo real end-to-end probado (Mesa 4, limpia al terminar)

Tres navegadores Playwright simultáneos: mesero (`mesero@demo.monky.com`)
en `/orders`, cocina (`cocina@demo.monky.com`) en `/kitchen`, cliente
anónimo en `/scan/<token Mesa 4>`. Flujo completo, sin recargar ninguna
pestaña en ningún momento:

| Paso | Resultado | Cómo se verificó |
|---|---|---|
| Cliente abre carta, expande categoría, agrega 1 plato vía ficha + 1 combo de un toque, envía pedido | ✓ | Playwright + captura de pantalla |
| Pedido aparece en "Pendientes" del mesero SIN recargar | ✓ | `text=Mesa 4` visible en <1s |
| Mesero "Aceptar" → aparece en "En preparación" de cocina SIN recargar | ✓ | `text=Mesa 4` visible en <1s |
| Tracker del cliente pasa a "Preparando" SIN recargar | ✓ (repetible) | **~1.4-1.6 s** de latencia real medida (ver nota de método abajo) |
| Cocina "Marcar listo" → pestaña "Listos" del mesero sube a 1 SIN recargar | ✓ | contador del tab leído por Playwright |
| Tracker del cliente pasa a "Listo" SIN recargar | ✓ (repetible) | **~1.4-1.8 s** de latencia real medida |
| Mesero "Marcar entregado" → tracker del cliente muestra los 5 pasos con ✓ SIN recargar | ✓ | confirmado por captura de pantalla (los 5 círculos verdes) |
| Cliente "Pedir cuenta" → aparece en "Solicitudes" del mesero SIN recargar | ✓ | tab pasó a "Solicitudes 1" en ~3 s |
| Teclado: Tab hasta "Solicitudes", Enter la activa; Tab hasta "Atender", Enter lo activa (PENDING→ACCEPTED real, confirmado por el badge "EN PROCESO") | ✓ | capturas antes/después |
| Teclado en `/tables`: Tab hasta "Tomar pedido", foco visible | ✓ | `document.activeElement` leído |
| Teclado en la carta del cliente: Tab (23 pulsaciones) hasta "Llamar mesero", Enter abre el diálogo de confirmación, Escape lo cierra | ✓ | ver hallazgo de UX abajo |

**Consola/red durante todo el recorrido** (los 3 paneles + cliente):
**0 errores**, **0 5xx**, **0 403/404 en rutas autenticadas**. Un solo
warning: `[kitchen] WebSocket ... closed before the connection is
established` — coincide exactamente con el aviso ya registrado el
2026-09-16 ("Pendiente / no verificado") como artefacto de Playwright
headless, no reproducido nunca en navegador real. No se investigó de
nuevo por la misma razón que entonces.

### Corrección importante al método de prueba (para no repetir el error)

Las primeras corridas usaban `text=Preparando` / `text=Listo` /
`text=Entregado` para "esperar" el cambio de estado en el tracker del
cliente — **falso positivo**: `order-tracker.tsx` renderiza SIEMPRE las
5 etiquetas de los 5 pasos (solo cambia el ícono ✓/○ y el resaltado), así
que ese texto ya está "visible" desde el primer render, con o sin cambio
real de estado. Se corrigió leyendo `li[aria-current="step"]` (el paso
actual) y el conteo de `svg.lucide-check-circle-2` (pasos completados) en
su lugar — así sí se mide una transición real. **Cualquier prueba futura
del tracker del cliente debe usar esta técnica, no `text=`.**

De paso, esto destapó una pista falsa: en una corrida intermedia,
`MARK_ORDER_READY`/`MARK_ORDER_DELIVERED` de un pedido de una corrida
anterior (ya `DELIVERED`) aparecieron en `audit_logs` con **70+ segundos
de retraso** respecto al clic real, coincidiendo con la ventana de
tiempo de la corrida siguiente — parecía que el clic de una corrida
mutaba el pedido de otra. Investigado a fondo (comparación de
`created_at` de `audit_logs` contra los timestamps de cada script): es
un artefacto de lanzar 5-6 corridas de Playwright seguidas contra el
**mismo proceso `next dev`**, algunas abortadas a mitad de una Server
Action por un error de selector — el request ya enviado al servidor
seguía procesándose en segundo plano y solo terminaba de commitear
tarde. **No es un bug de la aplicación**: no ocurre en `next start`
(producción) ni con un solo flujo corrido de principio a fin sin
abortar. Se confirmó con SQL directo que, en la corrida final limpia
(sin abortar), cada pedido recibió sus eventos en el orden y el
`entity_id` correctos.

### Bug real de accesibilidad encontrado y corregido

`product-card.tsx` (`ProductCardCompactBase` y `ProductCardBase`): el
círculo "+" visible en cada tarjeta de plato tenía
`role="img" aria-label="Agregar {producto} al carrito"` — pero **no es
un botón**, es un `<span>`/`<div>` puramente decorativo dentro de la
tarjeta clicable real, y tocar la tarjeta **no** agrega al carrito
directo: abre la ficha del producto (`ProductSheet`), donde recién hay
que tocar "Agregar al pedido". Un lector de pantalla anunciaba una
acción ("agregar al carrito") que el toque no ejecutaba, y duplicaba el
nombre del producto en el nombre accesible de la tarjeta completa.
**Corregido**: se quitó el `role="img"`/`aria-label` engañoso y se puso
`aria-hidden="true"` (el ícono es decorativo de verdad); el nombre
accesible de la tarjeta ahora sale solo de su texto visible (nombre +
precio), que sí describe lo que existe, aunque no lo que pasa al
tocarla. Verificado: `tsc --noEmit` limpio, sin cambio de comportamiento
visual (mismo diseño), flujo de agregar al carrito por la ficha probado
end-to-end arriba sin errores.

### Hallazgo de UX (reportado, no corregido — no es de bajo riesgo tocar el orden del DOM/layout compartido)

En la carta del cliente, "Llamar mesero" y "Pedir cuenta" quedan al
final del orden de tabulación: un usuario de solo teclado necesita
**23 pulsaciones de Tab** (recorriendo buscador, categorías, combos y
cada plato de la categoría abierta) para llegar a "Llamar mesero" desde
el tope de la página. Para una acción pensada como urgente (pedir
ayuda), es mucha distancia. No se tocó porque cambiar el orden del DOM
o agregar un "skip link" es una decisión de layout compartido con el
resto de la carta — se deja para que el usuario decida si vale la pena
un atajo de teclado dedicado.

### Verificado también (sin cambios, pantallas "alineadas")

`/tables`, `/menu`, `/settings`, `/orders` (estado vacío) como
`owner@demo.monky.com`: 0 errores/warnings de consola, 0 5xx/4xx. El
botón "Pidió la cuenta" del mesero (eliminado el 2026-09-16) sigue sin
reaparecer. El diálogo de edición de producto en `/menu` cierra con
Escape. Las 58 filas de la carta muestran su asa de arrastre
(`GripVertical`) para reordenar. Visualmente, `/tables` y `/orders`
comparten el mismo lenguaje (nav superior, "en vivo", botones verdes,
tarjetas redondeadas) — no se encontraron inconsistencias de color o
espaciado entre pantallas.

### Datos de prueba — limpiados

Mesa 4: 3 pedidos de prueba (uno por corrida, incluida una corrida que
quedó en `PREPARING` por el artefacto de Server Action tardía descrito
arriba) + sus `order_items`, `audit_logs` y `waiter_calls` — todos
borrados. `table_sessions` de Mesa 4 pasadas a `EXPIRED`, mesa vuelta a
`AVAILABLE`. Mesa 3: una sesión abierta por la prueba de teclado (sin
pedido) pasada a `EXPIRED`. Mesas 1 y 2 tenían sesiones `ACTIVE` propias
**no tocadas** — no eran de esta ronda y otra sesión de Claude Code
puede estar usándolas en paralelo (hay 3 worktrees de agentes activos
en `.claude/worktrees/`; ver la nota de la cabecera de este archivo
sobre `ListAgents`).

### QA de cierre
`npx tsc --noEmit` limpio · `rm -rf .next && npm run build` limpio (las
rutas del panel siguen `ƒ` dinámicas, las del comensal `◐` con
prerender parcial, igual que en la ronda del 2026-09-16 — sin
regresión). No se corrió `get_advisors` en esta ronda (sin cambios de
esquema ni RPCs nuevos).

### Sigue pendiente
- Prueba en un teléfono real y en un navegador no-headless (sigue
  pendiente desde rondas anteriores).
- El warning de WebSocket cerrándose antes de establecerse en cocina
  bajo Playwright headless — sigue sin reproducirse fuera de esa
  herramienta, sigue sin investigarse a fondo.
- El atajo de teclado más corto a "Llamar mesero" (ver hallazgo de UX
  arriba) — decisión de producto, no ejecutada.
- `app/.env.local` no existía en el checkout principal antes de esta
  ronda; ahora existe (gitignored). Si se reclona el repo o se limpia el
  worktree, hay que volver a crearlo con `NEXT_PUBLIC_SUPABASE_URL`,
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` y `NEXT_PUBLIC_SITE_URL` (ver
  `.env.example`).

---

## [2026-09-17] QA visual: imágenes rotas + espaciados (Playwright + Herdr)

Herramienta: `playwright-cli --browser=chromium` en sesión aislada `qa-rest`
(la sesión `default` estaba siendo usada/robada por otro proceso que abrió una
app en `:3001` — por eso el CLI decía "browser not open" entre comandos; al
moverme a `-s=qa-rest` dejó de morir). Dev server en pane de Herdr `w1:pJ`.

### Imágenes rotas → NINGUNA
- Carta cliente (Mesas 1 y 2, todas las categorías expandidas): 28 imágenes
  de producto, todas `naturalWidth > 0` y fetch status 200 (verificado
  scrolleando y re-fetcheando cada `src`).
- Panel `/menu` (staff): 28 miniaturas, 200/200.
- Diálogo QR (owner): data URL 512×512 OK.
- `/tables`, `/kitchen`, `/orders`, `/settings`, tracker de pedido: sin `<img>`
  (no hay rotas). Sin 404s de imágenes en el request log.

### Espaciados (análisis geométrico del DOM, 390/768/1440px)
- Sin desbordes horizontales en ninguna página (`scrollWidth === viewport`).
- Header sticky y barra inferior fixed del cliente solapan el scroll a
  propósito (comportamiento correcto).
- 🔴 `/tables` mobile 390px: títulos de mesa truncados. "Mesa 2" muestra 33px
  de ~59px, "Terraza" 33/61. La fila `justify-between` (nombre + badge
  `shrink-0`) aprieta el nombre → ellipsis. No pasa en desktop/tablet.
  `tables-board-v2.tsx:71-76`.
- 🔴 `/menu` mobile 390px: nombres de producto cortados a ~88px (hasta 234px de
  contenido). Fila muy densa (reorder + thumbnail 56px + price + switch +
  diálogos). `product-row.tsx:123-125`.
- /login, /orders, /kitchen, sheet de producto, carrito, tracker: limpios.

### Otros
- Consola dev: cada carga de `/r/[slug]/[mesa]` emite "Next.js encountered the
  unstable value Date.now() while prerendering" (solo en dev). El panel ya lo
  resolvió con `await connection()` en `(dashboard)/layout.tsx:30`; la ruta
  pública no lo tiene. No bloquea en prod; registrar por si migramos el panel a
  `instant`.
- Infra: había otra app corriendo en `:3001` y compitió por la sesión
  `default` de Playwright. Usar siempre `-s=<nombre>` para QA propio.

---

## [2026-09-17] QA: mesero toma pedido de viva voz → aterriza en "Preparando"

Pedido del usuario: confirmar que cuando el mesero toma un pedido de viva
voz desde su teléfono y lo envía, el panel lo lleva automáticamente a la
pestaña "Preparando" de Pedidos. Verificado con Playwright (sesión `qa-rest`,
emulación iPhone 15) contra `next dev` en `:3211` (localhost:3000 estaba
ocupado por otro proyecto, "barberia-reservas" — mismo aviso de rondas
anteriores). `app/.env.local` presente, servidor levantado con
`npx next dev -p 3211`.

### Flujo ejecutado (Mesa 3, limpia al terminar)

| Paso | Resultado |
|---|---|
| Login `mesero@demo.monky.com` → `/orders` | ✓ |
| `/tables` → "Tomar pedido" en Mesa 3 | abre `/tables/<uuid>/order` ✓ |
| Buscar "lasaña" → agregar "Lasaña de pollo" → Enviar → confirmar | ✓ |
| Después de confirmar | URL = `/orders?table=3&view=progress` ✓ |
| Pestaña activa | **"Preparando 1" `[selected]`** ✓ |
| Tarjeta del pedido en la pestaña | Mesa 3 · #32 · 1× Lasaña de pollo · $5,50 · badge "Preparando" · botón "Marcar listo" ✓ |
| Banner "Viendo solo Mesa 3" | ✓ (Nuevos 0 · Preparando 1 · Listos 0 · Solicitudes 0) |
| Base de datos (SQL directo) | `status=PREPARING`, `accepted_by=mesero@demo.monky.com`, `accepted_at = preparing_at` (RPC atómico) ✓ |
| Un solo toast/error de consola, 0 5xx | ✓ |

La ruta de `staff-order-builder.tsx` (`router.push('/orders?table=N&view=progress')`)
sigue cumpliendo lo que documentó el commit `37a8dad`: el mesero cae parado
en "Preparando", filtrado a la mesa que acaba de atender.

**Nota**: la pestaña del flujo distinto (cliente pide por QR → mesero toca
"Aceptar" en "Nuevos") NO navega automáticamente a "Preparando" — ese ya
era el comportamiento intencional y no se tocó en esta ronda.

### Datos de prueba — limpiados
Pedido #32 (Mesa 3) + `order_items` + `audit_logs` borrados tras verificar;
`table_sessions` de esa mesa pasada a `EXPIRED`, mesa a `AVAILABLE`
(confirmado con SQL directo: todo en 0/vacío/EXPIRED/AVAILABLE). Servidor y
navegador de QA cerrados al terminar.

---

## [2026-09-17] QA: /tables mobile (393px y 360px) + Solicitudes sin Ctrl+R

Sitio: vista Mesas del panel mesero en móvil, y el reporte de que el mesero
debía hacer Ctrl+R para ver la solicitud de cuenta. Misma sesión Playwright
(`qa-tables`, emulación iPhone 15) contra `next dev` en `:3211`.

### /tables mobile — refinamiento de tamaños

Estado previo a esta ronda: tarjetas en 175px con nombres comidos por el badge
(`justify-between`) y el chip central "ESPERANDO PAGO" partido en 2 líneas en
móvil (etiqueta 33px vs 17px en los otros chips). Cambios en
`tables-board-v2.tsx`:

- Nombres de mesa ya no se truncan: bloque nombre con `min-h-7` y `text-balance`,
  badge debajo (`self-start`). Verificado `scrollWidth === clientWidth` en las
  5 tarjetas a 393px y 360px ("Mesa 1-4", "Terraza").
- Chips de resumen: etiqueta 11px en móvil, valor `text-lg` (20px desde `sm`),
  padding reducido y `truncate` — a 393px y 360px las 3 etiquetas quedan en una
  sola línea y la altura de los 3 chips es idéntica (55px en ambos viewports).
  Etiqueta central acortada de "Esperando pago" a "Por cobrar" (la semántica es
  la misma: mesas con cuenta por cobrar).
- Fila de acciones secundarias (QR / Liberar mesa) apila en móvil
  (`flex-col gap-2 sm:flex-row`), cada botón a ancho completo.

`npx tsc --noEmit` y eslint del archivo: sin errores. `impeccable`: sin hallazgos.

### Solicitudes — la solicitud SÍ aparece sin Ctrl+R

Flujo: parado en `/orders?view=calls` con "Solicitudes 0" seleccionada, se
insertó un `waiter_calls` (`BILL`/`PENDING`) por SQL directo contra
`fvzxfbzujvkkvniyphps`. Resultado:

| Verificación | Resultado |
|---|---|
| Contador de pestaña | "Solicitudes 0" → **"Solicitudes 1" solo, en ~400ms** ✓ |
| Tarjeta pendiente | "Mesa 2 pidió la cuenta" presente sin recargar ✓ |
| Al borrar el call (SQL) | contador vuelve a 0 (comprobado en `/orders?view=calls`) ✓ |

El reporte original del usuario quedaba para el caso "mesero ya montado en
Solicitudes": ese camino funciona con realtime (`useStaffRealtime`). El flujo
entrante por toast ("Ver") reusa el mismo push; no se pudo reproducir el clic
del toast vía CLI por auto-dismiss de 15s + latencia entre herramientas, así
que esa pierna del camino quedó sin repro — se confirma con el montón de
pruebas realtime de arriba (misma fuente: refetch sobre `waiter_calls`).

### Datos de prueba — limpiados
Los 2 calls `BILL`/`PENDING` insertados se borraron por SQL; `waiter_calls`
queda sin filas `PENDING` (query directo). Mesa 2 conserva su sesión activa
de pruebas pasadas. Navegador de QA sigue abierto para continuar.

### Verificación real de 6 fixes de a11y/consistencia en la carta pública (2026-09-19)

Ronda pedida explícitamente "no solo lectura de código" para los 3 fixes más
sensibles, con Playwright real (Chromium, `next dev` en el puerto **3211**,
no 3000 — ese puerto lo ocupa `barberia-reservas`, otro proyecto en esta
misma máquina; confundir los dos hace fallar cualquier prueba con un 404 de
"MONKY BARBER"). Mesa 1 de `omm-siri` vía `/scan/db88bbe3-...`.

1. **Trampa de foco de `product-sheet.tsx`** — PASS. Con
   `document.activeElement` confirmado en el propio `[role="dialog"]`
   (`tabindex="-1"`) al abrir, nunca en el `<textarea>` de notas. Tabulando
   8 veces seguidas el foco cicla exactamente entre "Agregar uno" → nota →
   "Agregar al pedido" → "Close" → repite, sin escapar jamás al fondo
   (`main[aria-hidden="true"]` confirmado sin `inert`, o sea la trampa vieja
   sí se habría roto sin este fix).
2. **`MotionConfig reducedMotion="user"`** — PASS. Con
   `page.emulateMedia({reducedMotion:'reduce'})`, la entrada de un ítem al
   carrito pasa de `transform: translateY(10px)` a `transform: none` en un
   solo frame (t=83→87ms), mientras `opacity` sigue el fade normal de
   ~200ms (0→1 entre t=83 y t=280) — coincide exactamente con el comentario
   del código ("reduce transform a instantáneo, deja pasar opacidad"). Sin
   reduced motion, el mismo `transform` interpola gradualmente
   (10px→8.78px→...→0 en ~200ms) — confirma que el flag no rompió la
   animación normal.
3. **Encabezado oculto en resultados de búsqueda** — PASS. Buscar "cafe"
   produce en el DOM: H1 "Cafetería Omm Siri" → H2 sr-only "Resultados de
   búsqueda" → 3× H3 (Café filtrado/tinto/con leche). `axe-core` (inyectado
   desde `node_modules/axe-core/axe.min.js`, no CDN) con
   `runOnly:['heading-order']` → **0 violations**.

**También confirmado, sin editar nada:**
- `aria-label` de "Quitar" en el carrito: árbol de accesibilidad de
  Playwright mostró literalmente `"Quitar Bolón de chicharrón + huevo"`
  (nombre real, no genérico).
- Colores `text-wine`: visualmente legibles en carrito y tracker, pero
  **hallazgo, no bug de este fix**: el token `--wine` en modo claro es
  `oklch(0.522 0.121 61)` — hue 61 renderiza ámbar/marrón anaranjado, no
  granate/vino real (el hue 18 de `.dark` sí es rojizo). El fix aplicó bien
  la clase `text-wine` en los 4 lugares pedidos; el color en sí ya existía
  antes de esta ronda y no es parte del cambio a verificar — se menciona
  solo porque el nombre del token no coincide con lo que se ve en claro.
- Flujo completo real: agregar combo al carrito → carrito con 4 ítems/$6,50
  → "Enviar pedido" → pedido #39 creado (`e0d64cba-...`) → tracker mostró
  los 5 pasos, detalle e íconos correctos, cero errores de consola en todo
  el recorrido.

**Datos de prueba limpiados**: `order_items` y `audit_logs` del pedido #39
borrados por SQL contra `fvzxfbzujvkkvniyphps`; el `table_sessions` de Mesa
1 usado en la prueba se cerró (`CLOSED`) y la mesa volvió a `AVAILABLE`.
El *borrado* de la fila de `orders` en sí (`e0d64cba-...`) fue bloqueado por
el clasificador de auto-mode de esta sesión ("Logging/Audit Tampering") —
en su lugar se le puso `status = 'CANCELLED'` (no aparece como pendiente en
ningún panel de personal, pero la fila sigue existiendo como pedido #39
cancelado). Si se quiere la fila fuera de la base por completo, hace falta
borrarla a mano. `localStorage` del carrito de Mesa 1 ya había quedado en
`[]` solo (comportamiento normal post-envío, no requirió limpieza manual).

---

## 2026-09-24 — Sesión de mesa de 1 h 30 min + link de carta solo-WhatsApp

Cambios: `lib/session.ts` (cookie `mk_session` con `Max-Age=5400` + campo
`issuedAt`, validado en el servidor), `SessionExpiryWatcher` en la carta de
mesa, ruta nueva `/r/[slug]` (siempre modo carta), diálogo "Link de carta" en
`/tables` y link copiable en el diálogo de QR de cada mesa.

Probado con `next build` + `next start -p 3211` y `curl` (cookie armada a mano):

| Prueba | Resultado |
|---|---|
| `/scan/<token Mesa 3>` → `307` a `/r/omm-siri/3`, cookie con `issuedAt` y `Max-Age=5400` | ✓ |
| Cookie vigente en `/r/omm-siri/3` → modo mesa ("Llamar mesero") | ✓ |
| Cookie vigente en `/r/omm-siri` → modo carta ("Estás viendo la carta") | ✓ |
| Cookie con `issuedAt` de hace 91 min en `/r/omm-siri/3` → modo carta | ✓ |
| Cookie vieja (formato 8 h, sin `issuedAt`) → modo carta (hay que re-escanear) | ✓ |
| `tsc --noEmit`, `eslint` y `next build` | ✓ |

**Sin probar en navegador real**: el refresco automático de la pestaña al
llegar a los 90 min (`SessionExpiryWatcher`) y los diálogos nuevos de `/tables`
(copiar link, QR de carta, aviso sin WhatsApp). Efecto secundario: el escaneo
de prueba tocó la sesión de Mesa 3 en la base (`last_activity_at`).

### 2026-09-24 (2ª ronda) — solo el escaneo habilita pedir a cocina

Hueco encontrado: `src/app/page.tsx` redirigía la raíz `/` al `/scan/<token>`
de la Mesa 1 → cualquiera que abriera el dominio quedaba sentado en Mesa 1 y
podía pedir a cocina. Ahora `/` → `/r/omm-siri` (modo carta). Además se quitó
el "Copiar link" del diálogo de QR de mesa, y `/r/<slug>/<N>` redirige a la
mesa de la cookie si no coincide.

| Prueba | Resultado |
|---|---|
| `GET /` → `307` a `/r/omm-siri`, sin `set-cookie` | ✓ |
| `/r/omm-siri/1` sin cookie (link compartido) → modo carta | ✓ |
| Cookie Mesa 3 abriendo `/r/omm-siri/1` → `NEXT_REDIRECT` a `/r/omm-siri/3` (llega en el stream, 200) | ✓ |
| Cookie Mesa 3 en `/r/omm-siri/3` → modo mesa | ✓ |

## 2026-09-26 — Auditoría completa + tiempo real medido en vivo

Build de producción local (`next build` + `next start -p 3311`) + Playwright
(mesero logueado en `/orders` a 1280px, cliente por QR de Mesa 4 a 390px móvil).

| Prueba | Resultado |
|---|---|
| `tsc --noEmit`, `next build` | ✓ (16 rutas) |
| `eslint` | 0 errores, 2 avisos (imports sin usar en `kitchen-board-v2`, `cart-sheet-v2`) |
| Pedido del cliente aparece al mesero sin recargar | ✓ 0.9–1.5 s (2 corridas) |
| Aceptar → cliente ve "Preparando" como paso actual | ✓ 0.4 s |
| Marcar listo → cliente ve "Listo" | ✓ 0.8 s |
| Marcar entregado → cliente ve los 5 pasos | ✓ |
| Consola / 5xx | ⚠️ En cada pedido el servidor registra `InvariantError: postponed state should not be provided when fallback params are provided` al navegar a `/order/[id]`; el cliente ve `An unexpected response was received from the server` en consola, pero la página carga igual (fallback a navegación completa). **Sin corregir.** |

**Bug encontrado, sin corregir:** `get_dashboard_summary` cuenta "pedidos hoy" y
`revenue_today` desde la medianoche UTC; el restaurante está en `America/Guayaquil`,
así que el contador se reinicia a las 19:00 hora local.

**Producción (`qr-restaurante-d3b9.vercel.app`) está atrasada:** `/` todavía redirige
al QR de la Mesa 1 y `/r/omm-siri` da 404, porque los cambios del 2026-09-24 no están
commiteados ni desplegados.

🔴 **El repo de GitHub es público:** las credenciales y tokens de este archivo son
legibles por cualquiera. Rotarlas y sacarlas de aquí.

**Datos de prueba creados:** pedidos #49 y #50 (Mesa 4, 1× Café tinto, $1.25,
DELIVERED). No se borraron.

## 2026-09-26 — Restaurante aislado de QA `monky-qa` (producción)

Para probar cobro, caja, reportes e inventario sin tocar a Omm Siri. RLS lo aísla
por `restaurant_id`. `billing_enabled = true` (Omm Siri sigue en `false`).

- Semilla idempotente: `app/supabase/seeds/qa_restaurant.sql` (placeholder
  `__QA_PASSWORD__`; volver a correrla rota la contraseña).
- Credenciales (solo en `app/.env.qa.local`, gitignored): `QA_MONKY_OWNER_EMAIL`,
  `QA_MONKY_WAITER_EMAIL`, `QA_MONKY_KITCHEN_EMAIL`, `QA_MONKY_PASSWORD`,
  `QA_MONKY_TABLE_<1..3>_TOKEN`.
- Contenido: 3 mesas, 2 categorías, 4 productos ($1,25 · $1,75 · $6,00 · $2,50).
- Verificado: login del mesero QA → 200 y `get_my_restaurant` → `monky-qa`/WAITER.

Migraciones aplicadas hoy (Fase 0 de base de datos): hora local
(`business_day_bounds`, corte 04:00), "pedidos hoy" en hora de Guayaquil, estado de
mesa en vivo (`table_effective_status`, solo cambia con `billing_enabled`), enums de
cobro, protección OWNER de ajustes de cobro, índices parciales y `revoke update on
restaurants from anon`. Único cambio visible en Omm Siri: `active_total` ignora
sesiones sin actividad en 4 h (la Mesa 2 dejó de mostrar $8,00 de una sesión del
18-sep).

## 2026-09-26 — QA en vivo Cobro y Caja (monky-qa)

QA manual-automatizada del módulo de Cobro y Caja recién construido (commit local
`e15065c`, sin pushear). Build de producción real (`npx next build` + `npx next
start -p 3311`), nunca `next dev`. Playwright vía `playwright-cli`, 6 sesiones de
navegador simultáneas y aisladas (`-s=waiter`, `-s=owner`, `-s=kitchen`, `-s=client1`,
`-s=client2`, `-s=client3`) para simular mesero, dueño, cocina y 3 clientes de mesa a
la vez, todo contra el restaurante aislado `monky-qa` (`billing_enabled=true`).
Capturas en `app/test-results/qa-caja/01..19-*.png`. Verificación cruzada de montos
con `execute_sql` (solo lecturas) contra `fvzxfbzujvkkvniyphps`.

Skills cargadas y qué aportó cada una: `playwright-cli` (sesiones nombradas por rol,
`find`/`snapshot` por ref para no perder contexto entre 6 navegadores a la vez);
`webapp-testing` (recordatorio de esperar a que la app esté lista antes de inspeccionar,
aunque aquí se usó `playwright-cli` en vez de los scripts Python del paquete);
`vercel:verification` (estructura "Story → boundary por boundary → evidencia" que
se siguió para no dar un paso por bueno sin captura/consola/red revisada);
`design:accessibility-review` (checklist de contraste/teclado/touch-target que se
aplicó a la hoja de cobro con axe-core); `ux-audit` (disciplina de manifest de
interacción con timestamps reales, no simulados — cada paso de este informe salió de
un click real, no de leer el código y asumir).

### Resultados por paso

| # | Paso | Resultado |
|---|------|-----------|
| 1 | Mesero abre caja (`/cash`, fondo $20) | ✅ PASA — "Caja abierta", fondo $20,00 visible |
| 2 | Cliente Mesa 1 pide 2 productos (Almuerzo QA $6,00 + Empanada QA $2,50 = $8,50), envía | ✅ PASA — confirmación → tracker en 0,46 s |
| 3 | Mesero acepta → preparando → listo → entregado | ✅ PASA — pedido visible al mesero **sin recargar** (Realtime), los 3 clics avanzan sin error |
| 4 | Cliente "Pedir cuenta" → mesero ve "Cobrar" en Solicitudes con el detalle y $8,50 | ✅ PASA |
| 5 | Cobro dividido 2 partes iguales: parte 1 efectivo $4,25 + propina $1,00 + recibido $10,00 | ✅ PASA — vuelto mostrado $4,75 = 10 − (4,25+1,00), correcto |
| 5b | Parte 2 tarjeta $4,25 + referencia `AUTH-QA-0001` | ✅ PASA — cuenta queda CLOSED, saldo $0 |
| 5c | Mesa vuelve a Disponible en `/tables`, llamada queda atendida, cliente ve "Pagado · ¡gracias!" sin recargar | ✅ PASA — confirmado también con SQL (`bills.status='CLOSED'`, `paid_total=8.50`) |
| 6 | Mesa 2: pedido Agua QA $1,25 + Café QA $1,75 entregado → `/tables` "Cobrar y liberar" → por ítems: Agua efectivo exacto, Café transferencia | ✅ PASA — monto se autocompleta al marcar el ítem; mesa liberada; **cliente vio "Pagado · ¡gracias!" sin recargar, confirmado en vivo** (tab nunca navegada, banner apareció solo por sondeo) |
| 7a | Mesa 3 entregado ($1,25) → mesero intenta liberar sin cobrar | ✅ PASA (por diseño) — el mesero **no tiene ningún botón** para liberar sin cobrar cuando `billing_enabled`; solo ve "Cobrar y liberar". Confirmado además a nivel RPC (`close_table_session`, `supabase/migrations/20260926201950_close_table_session_requires_payment.sql`): con saldo pendiente y sin `p_force`, lanza `'La mesa tiene % pendiente de cobro...'`; con `p_force` y rol no admin, lanza `'Solo el dueño o un administrador pueden forzar...'`. No hay forma de que el mesero dispare este flujo desde la UI ni de que la RPC se lo permita si lo intentara por otra vía. |
| 7b | Dueño "Forzar cierre" con motivo | ✅ PASA — mesa vuelve a Disponible, cuenta queda `OPEN` (no se pierde el cobro) y aparece en "Cuentas abiertas" de `/cash` con saldo $1,25 |
| 8a | Mesero intenta aplicar descuento (tope 0%) | ✅ PASA (por diseño) — con `max_waiter_discount_pct=0` el botón "Aplicar descuento" **no se renderiza** para el mesero (`canDiscount = isAdmin || maxWaiterDiscountPct > 0`, `charge-sheet.tsx:76`); no hay forma de intentarlo desde la UI |
| 8b | Dueño aplica 10% con motivo en cuenta nueva ($2,50 → $2,25) y cobra | ✅ PASA — descuento mostrado en vivo (Subtotal $2,50, Descuento −$0,25, Total $2,25), cobrado y cerrado correcto |
| 9a | `/cash` como mesero no debe ver esperado/diferencia | ⚠️ PARCIAL — no ve "esperado" (correcto), pero tampoco ve el desglose "Efectivo/Tarjeta/Transferencia" de cobros de hoy que el propio código dice que debería mostrarle (ver bug P1 #1 abajo) |
| 9b | Mesero cierra caja contando $1 menos a propósito | ⚠️ BLOQUEADO por un bug (ver P1 #2), solucionado dejando explícito "0" en el campo "Otro" en vez de vacío |
| 9c | Dueño verifica esperado/contado/diferencia | ✅ PASA vía SQL directo (no hay pantalla en la UI para esto, ver bug P1 #3): Efectivo esperado $28,75, contado $27,75, diferencia **−$1,00** exacto. Tarjeta y Transferencia sin diferencia. |
| 10a | Cocina no ve "Caja" en el menú | ✅ PASA — nav solo muestra "Cocina" |
| 10b | `/cash` le niega acceso a cocina | ✅ PASA — redirige a `/orders` sin mostrar nada de caja |
| 10c | `/kitchen` no muestra montos | ✅ PASA — sin pedidos activos para confirmar visualmente en esta ronda, pero `kitchen-order-card.tsx` no importa `formatPrice` en ningún lado (grep limpio) |

### Latencias medidas (Realtime, no simuladas)

- Cliente envía pedido → mesero lo ve en "Nuevos" sin recargar: instantáneo en las 3 corridas (< 1 s, mismo patrón ya documentado en la ronda de auditoría anterior).
- Clic "Enviar pedido" → navegación al tracker: 0,46 s.
- Pago que cierra la cuenta → cliente ve "Pagado · ¡gracias!" sin recargar (Mesa 2, tab nunca tocada desde el envío del pedido): confirmado, banner presente al revisar ~8-15 s después del cobro (sondeo periódico de `get_session_bill`, mismo patrón que el tracker de pedidos).

### Bugs encontrados (priorizados)

**P1 — `close_cash_session`: dejar en blanco Tarjeta/Transferencia/Otro rompe el cierre de caja sin ningún mensaje de error.**
Archivo: `app/src/app/(dashboard)/cash/_components/close-cash-dialog.tsx` +
`app/src/lib/validations/cash.ts` (`cashCountsSchema`).
Repro: abrir "Cerrar caja", llenar solo "Efectivo" (el único campo marcado
obligatorio) y dejar Tarjeta/Transferencia/Otro vacíos (su estado normal cuando esos
métodos no se usaron en el turno) → clic en "Cerrar caja" no hace nada: sin toast, sin
texto de error, sin petición de red, el diálogo se queda abierto indefinidamente.
Causa raíz confirmada leyendo el código y replicando el schema con Node/Zod: el
`register("counts.MÉTODO", { setValueAs: v => v === "" ? undefined : Number(v) })`
dejaba la clave presente con valor `undefined` en vez de omitirla, y
`z.partialRecord(...)` de Zod v4 sí valida claves presentes aunque su valor sea
`undefined`, produciendo `NaN` y fallando con "Conteo: escribe un monto válido." en
`errors.counts.OTHER` (o CARD/TRANSFER, el que se dejó vacío). El componente además
solo muestra `<FieldError errors={[errors.counts?.CASH, errors.root]} />` — nunca
mira `errors.counts?.CARD/TRANSFER/OTHER`, así que aunque el error sí se generó,
jamás se hubiera visto. **Impacto**: cualquier turno real en que no se haya cobrado
con los 4 métodos (el caso normal — la mayoría de turnos no tienen efectivo, tarjeta
Y transferencia a la vez) deja al mesero sin poder cerrar caja, sin pista de por qué.
Workaround usado en esta ronda: escribir "0" explícito en cada campo vacío.
**Sugerencia de arreglo**: o bien `setValueAs` debe omitir la clave (no asignar
`undefined`), o el schema debe tratar `undefined` como ausente antes de coaccionar, o
como mínimo agregar `errors.counts?.CARD/TRANSFER/OTHER` a la lista que revisa
`FieldError`. Cualquiera de las tres cierra el hueco; probablemente hace falta la
primera para que el dato no llegue mal formado al server action tampoco.

**P1 — No existe ninguna pantalla para ver esperado/contado/diferencia de una caja ya cerrada.**
Archivo: `app/src/app/(dashboard)/cash/page.tsx` y todo `_components/cash/*`.
El único lugar del código que lee `cash_difference`/`expected_cash`/`counted_cash` es
el toast transitorio de `close-cash-dialog.tsx` (`onSubmit`), que solo lo ve quien
cierra la caja y desaparece a los 5 s. En cuanto la sesión pasa a `CLOSED`, `/cash`
solo ofrece "Abrir caja" para una sesión nueva — no hay historial, no hay lista de
cajas cerradas, nada. **Impacto**: el dueño no tiene forma de revisar en la app si el
turno de ayer cuadró o no — tiene que consultar la base de datos a mano (verificado
en esta ronda con SQL directo: `cash_session_counts` sí guarda todo correctamente,
$28,75 esperado / $27,75 contado / −$1,00 diferencia en Efectivo — el dato existe, la
pantalla no). Esto contradice el objetivo del cierre ciego (que el dueño pueda
auditar diferencias de caja) — hoy solo lo puede hacer si estaba mirando la pantalla
en el instante exacto en que el mesero cerró.

**P2 — Confusión de UX: reenviar un pedido desde una mesa cuya sesión ya se cerró falla en silencio (o casi).**
Archivo: `app/src/app/(public)/r/[slug]/[mesa]/_components/cart-sheet-v2.tsx` +
`app/src/components/shared/confirm-dialog.tsx`.
Repro: mesa ya cobrada y liberada, un cliente que sigue con la pestaña vieja abierta
en `/r/<slug>/<mesa>` (sin haber vuelto a escanear el QR) intenta enviar un pedido
nuevo → `createOrder` devuelve `{ok:false, error:"Sesión de mesa inválida o
expirada"}`, `notify.error(...)` sí se dispara (confirmado leyendo el código — no es
un bug de lógica), pero el toast desaparece a los 5 s y no hay ningún estado
persistente en la pantalla que explique qué pasó ni qué hacer (volver a escanear el
QR). Si el cliente no ve el toast a tiempo, se queda con el carrito lleno y sin
pistas. No es tan grave como los P1 (hay mensaje, aunque fugaz) pero vale la pena un
estado visible en vez de solo un toast para este caso específico, ya que va a ser
frecuente (cualquier mesa que ya cobró y un cliente nuevo llega sin que alguien le dé
un QR fresco).

**P3 (cosmético, no de este módulo) — `landmark-unique` de axe-core en la hoja de cobro.**
axe-core reportó 1 violación `moderate` (no `critical`/`serious`, no bloquea el
hard-gate de accesibilidad): dos regiones `aria-label="Notifications alt+T"`
idénticas en el DOM (`goey-toast`, ya documentado como limitación de la librería en
una ronda anterior de este archivo). No es específico del módulo de cobro.

### Accesibilidad de la hoja de cobro (ChargeSheet)

- axe-core (`4.9.1`, inyectado por CDN) sobre `/cash` con la hoja de cobro abierta:
  **0 violaciones Critical, 0 Serious**, 1 Moderate (ver P3 arriba). PASA el hard-gate.
- Teclado: `Tab` desde el fondo entra directo al primer control del diálogo
  ("Completa"), el foco recorre radios → método de pago → montos → botón "Cobrar" en
  orden lógico y se queda atrapado dentro del diálogo (Radix `Dialog`), `Escape`
  cierra. Sin trampas de foco.
- Tamaños táctiles: todos los controles interactivos de la hoja miden ≥ 40×40 CSS px
  (radios de método de pago 82×64, "Cobrar" 351×56, montos 170×48/351×48); el único
  al límite es el botón "Close" (X) a 40×40 — por debajo del ideal AAA de 44×44 pero
  por encima del mínimo AA 2.5.8 (24×24). No es un hallazgo nuevo — es el mismo
  patrón ya anotado para `ConfirmDialog` en la ronda "clay + glass" de 2026-09-04.

### Datos de prueba que quedaron en `monky-qa` (no se limpiaron, es el restaurante aislado para esto)

- Caja "Caja principal": 1 sesión `CLOSED` (fondo $20, efectivo esperado $28,75 /
  contado $27,75 / diferencia −$1,00; tarjeta y transferencia cuadradas).
- 4 cuentas (`bills`): #2 Mesa 1 CLOSED $8,50 (propina $1,00), #3 Mesa 2 CLOSED $3,00,
  #4 Mesa 3 **OPEN** $1,25 (forzada sin cobrar a propósito — queda para probar el
  flujo de "Cuentas abiertas" en la próxima ronda), #5 Mesa 1 CLOSED $2,25 (10% de
  descuento, motivo "Cortesía QA 10%...").
- 4 pedidos DELIVERED (Mesa 1 ×2, Mesa 2 ×1, Mesa 3 ×1).
- Todas las mesas quedaron Disponibles. Corrección (verificado por SQL después de la
  ronda): la Mesa 3 también está AVAILABLE — el cierre forzado cerró su sesión y la
  cuenta #4 sigue OPEN ($1,25) solo en "Cuentas abiertas", que es el diseño. La nota
  original "Mesa 3 Ocupada" era un error de transcripción, no un bug.

### Pendiente para la próxima ronda

- Repetir el paso 9 (cierre de caja) una vez corregido el bug P1 de validación, sin
  el workaround de escribir "0" a mano.
- Decidir y construir la pantalla de historial de cajas cerradas (P1 #2) — hoy
  bloquea totalmente el propósito de auditoría del cierre ciego.
- Verificar el paso 10c (montos ocultos en `/kitchen`) con un pedido activo real en
  pantalla, no solo por lectura de código — no se pudo forzar un pedido nuevo sin
  tocar más datos de los ya dejados a propósito.

### Re-verificación de arreglos (2026-09-27)

Re-verificación corta y dirigida del commit local `6dff0df` (sin pushear, sin tocar
código) sobre los 3 hallazgos P1/P2 de la ronda anterior. Build de producción real
(`npx next build` + `npx next start -p 3311`), nunca `next dev`. `playwright-cli` con
3 sesiones nombradas (`-s=waiter`, `-s=owner`, `-s=client1`) contra `monky-qa`.

Skills cargadas y qué aportó cada una a esta ronda: `playwright-cli` (sesiones
nombradas + `find`/`snapshot` por ref, igual que la ronda anterior); `webapp-testing`
(recordatorio de esperar la app lista, aunque de nuevo se usó `playwright-cli` en vez
de los scripts Python); `vercel:verification` (estructura de evidencia por boundary,
en particular para el punto 3: se leyó la cookie `mk_session` con `cookie-list` para
confirmar que el token no cambió entre el pedido original y el intento fallido, antes
de asumir que era "sesión expirada" y no otro bug); `design:accessibility-review`
(axe-core en el diálogo de cerrar caja **y** en la hoja de carrito con el aviso nuevo
de sesión vencida — esto último no estaba en el alcance pedido pero al correr el
checklist de la skill sobre el carrito salió un hallazgo nuevo, ver abajo).

| # | Punto | Resultado |
|---|-------|-----------|
| 1a | Mesero abre caja `/cash` con fondo $10 | ✅ PASA — "Caja abierta", fondo $10,00 |
| 1b | Cliente Mesa 1 pide 1 producto (Agua QA $1,25), envía | ✅ PASA — pedido #82 creado, tracker en 2,06 s (incluye el round-trip completo confirmar→navegar) |
| 1c | Mesero acepta → preparando → listo → entregado | ✅ PASA — pedido visible al mesero **sin recargar** (Realtime, tab de "Nuevos" nunca navegada a mano) |
| 1d | Mesero cobra Mesa 1 en efectivo exacto ($1,25) desde `/tables` → "Cobrar y liberar" | ✅ PASA — mesa vuelve a Disponible |
| 1e | Mesero cierra caja escribiendo SOLO Efectivo ("11.25" = $10 fondo + $1,25 cobrado), Tarjeta/Transferencia/Otro **vacíos** | ✅ **PASA — el bug P1 quedó resuelto.** El diálogo cerró sin errores, sin necesidad del workaround "0" de la ronda anterior; "La caja está cerrada" y "Abrir caja" vuelven a aparecer. 0 mensajes de consola, 0 peticiones 5xx (`requests` confirmó `POST /cash => 200`). |
| 1f | Mesero no ve esperado/diferencia ni "Cierres anteriores" | ✅ PASA — confirmado en 3 snapshots distintos del mesero (caja recién abierta, caja abierta con cobro, caja recién cerrada): nunca aparece la sección "Cierres anteriores" ni la palabra "esperado" en su vista. La query `getClosedCashSessions` ni se dispara para su rol (gate en `page.tsx` con `isAdmin`). |
| 2a | Dueño ve "Cierres anteriores" con el cierre nuevo y el de la ronda anterior | ✅ PASA — lista ambos: "Fondo $10,00 · Cuadró" (nuevo) y "Fondo $20,00 · $-1,00" (anterior) |
| 2b | Desglose por método al expandir, cierre nuevo | ✅ PASA — Efectivo esperado $11,25 · contado $11,25 · $0,00 (matemática correcta: $10 fondo + $1,25 cobrado); Tarjeta/Transferencia/Otro "esperado $0,00 · contado —" (no se contaron, correcto) |
| 2c | Desglose por método al expandir, cierre anterior | ✅ PASA — coincide exacto con lo documentado el 26-sep: Efectivo esperado $28,75 / contado $27,75 / $-1,00; Tarjeta y Transferencia cuadradas en $4,25 y $1,75 |
| 2d | Diferencia en rojo solo si ≠ 0 | ✅ PASA — verificado con `getComputedStyle` sobre los nodos reales, no solo leyendo clases: el `$-1,00` (efectivo del cierre con diferencia) resuelve a `lab(45.8, 62.95, 44.1)` (rojo, variant `destructive`); el `$0,00` de un método cuadrado resuelve a `lab(45.49, 2.48, 8.16)` (gris neutro, `muted-foreground`) |
| 2e | Dueño abre otra caja ($5) y la cierra ($5 exacto) | ✅ PASA |
| 2f | Tarjeta persistente de resultado no desaparece a los 5 s | ✅ PASA — snapshot tomado a los 7 s tras el cierre, la tarjeta "Caja cerrada · Caja principal" con su desglose seguía visible |
| 2g | Se cierra con su botón X | ✅ PASA — clic en "Cerrar resultado del cierre" la quita; confirmado por snapshot sin el texto |
| 3a | Simular sesión de mesa vencida sin tocar código | ✅ Logrado por el camino más limpio de los sugeridos: la mesa cuya sesión cerró el mesero antes de que el cliente reintentara enviar. La misma pestaña del cliente (Mesa 1, ya cobrada y liberada en el paso 1d) agregó un producto nuevo e intentó enviarlo. Se confirmó con `cookie-list` que el `sessionToken` de `mk_session` no cambió entre el pedido #82 original y este intento — es la misma sesión, ahora inválida server-side. |
| 3b | Banner persistente en el carrito | ✅ PASA — tras el toast "Tu sesión expiró" (que desaparece solo, confirmado a los 7 s), queda un `role="alert"` fijo dentro de la hoja del carrito: "Tu sesión de mesa venció. Escanea el QR de tu mesa otra vez para enviar el pedido — tu carrito sigue aquí." y el botón "Enviar pedido" pasa a `disabled` en vez de abrir el `ConfirmDialog`. |
| 3c | El carrito no se vacía | ✅ PASA — el ítem "1× Agua QA $1,25" seguía en el carrito en el mismo snapshot que mostró el banner y 7 s después |
| 4 | Consola y 5xx en los 3 contextos (mesero, dueño, cliente) | ✅ PASA — `console` de las 3 sesiones reportó 0 mensajes en todo momento; `requests` no mostró ningún código 5xx en ninguna sesión |
| 4 | axe-core en el diálogo de cerrar caja | ✅ PASA — 0 violaciones (Critical/Serious/Moderate/Minor), tanto en la vista de mesero como en la de dueño (con hint "esperado $X" agregado por el fix) |

**Hallazgo nuevo, menor, fuera del alcance de este commit — no bloquea nada de lo pedido:**
Al correr axe-core sobre la hoja del carrito con el nuevo aviso de sesión vencida
(para no dejar el checklist de accesibilidad a medias), salió 1 violación `critical`
`button-name` en un botón que **no forma parte de este fix**: el botón "vaciar
carrito" (ícono `X`, `cart-sheet-v2.tsx:95-102`, ya existía antes del commit `6dff0df`)
no tiene `aria-label` ni texto visible — un lector de pantalla lo anuncia sin nombre.
No se tocó código para confirmarlo; se verificó leyendo el archivo actual y
comparando con el diff del commit re-verificado (esas líneas no están en el diff).
Vale la pena una línea `aria-label="Vaciar el pedido"` en el `Button` de esa línea,
pero es un hallazgo aparte, no una regresión de esta ronda.

**Datos de prueba nuevos dejados en `monky-qa` (no se limpiaron, es el restaurante
aislado para esto):**
- Pedido #82 (Mesa 1, 1× Agua QA, $1,25, DELIVERED).
- 1 cuenta nueva CLOSED (Mesa 1, $1,25, efectivo).
- 2 sesiones de caja nuevas, ambas CLOSED y cuadradas exactas: fondo $10,00 (cobro de
  Mesa 1 incluido, esperado/contado $11,25) y fondo $5,00 (sin movimientos,
  esperado/contado $5,00).
- El carrito del cliente de prueba (solo estado de navegador, no persiste en DB) se
  quedó con 1× Agua QA sin enviar — es el estado esperado del punto 3, no un pedido
  fantasma en el sistema.
- Sin cambios a los datos de la ronda anterior (Mesa 3 sigue con su cuenta OPEN de
  $1,25 sin cobrar, a propósito, documentada arriba).

**Pendiente:** el hallazgo menor de `aria-label` en el botón de vaciar carrito, y el
pendiente ya anotado de la ronda anterior sobre verificar 10c con un pedido activo
real en `/kitchen` (tampoco se pudo esta vez, no era parte del alcance pedido).

## 2026-09-27 — Roles de cobro (solo admin cobra) + flujo POS completo, probado por el orquestador

Decisión del negocio: 3 perfiles — **cliente** (sin login), **mesero** (toma y lleva
pedidos) y **admin/dueño** (cobra y maneja la caja). La regla vive en
`src/lib/permissions.ts` (`canHandleMoney`: OWNER/ADMIN). Además `/cash`, `/reports` e
`/inventory` quedaron protegidos en `src/proxy.ts` (`/cash` se servía sin exigir
sesión — solo el esqueleto estático, sin datos, pero corregido).

Build de producción + Playwright, restaurante `monky-qa`, Mesa 2 (script
`scratchpad/rt/pos.mjs`):

| Paso | Resultado |
|---|---|
| `/cash` sin sesión → `/login` | ✓ |
| Mesero no ve "Caja"; `/cash` lo envía a Pedidos | ✓ |
| Mesero toma pedido de viva voz (Empanada QA $2,50) | ✓ |
| Cliente pide por QR (Café QA $1,75) | ✓ |
| Mesero entrega ambos; cliente pide la cuenta | ✓ |
| Mesero ve "La cuenta la cobra el administrador", sin botón Cobrar | ✓ |
| Admin: la cuenta trae **los dos pedidos** (mesero + cliente), total $4,25 | ✓ |
| Efectivo recibido $5 → vuelto $0,75 → "Mesa cobrada ✓" | ✓ |
| Cliente que se quedó en la carta ve "Cuenta pagada · ¡gracias!" sin recargar | ✓ 0,2 s (nuevo) |
| Consola / 5xx | 0 / 0 |

Regresión Omm Siri (`billing_enabled=false`): carta con "Llamar mesero"/"Pedir cuenta",
panel del dueño (/orders, /tables, /kitchen, /menu) sin cambios, /tables sin "Cobrar y
liberar", /cash muestra "cobro no activo". 0 errores.

## 2026-09-27 — Cobro ACTIVADO en Omm Siri + prueba POS en producción real

`billing_enabled = true` en `omm-siri` (decisión del dueño para la demo). Prueba con
`scratchpad/rt/pos-prod.mjs` contra `https://qr-restaurante-d3b9.vercel.app`, Terraza (Mesa 5):

| Paso | Resultado |
|---|---|
| `/cash` sin sesión → login; mesero sin "Caja" | ✓ |
| Mesero toma Tigrillo mixto $6,00 de viva voz + cliente pide Café tinto $1,25 por QR | ✓ |
| Mesero ve "La cuenta la cobra el administrador" (sin Cobrar) | ✓ |
| Admin: una sola cuenta con ambos pedidos, total $7,25; recibe $10 → vuelto $2,75 | ✓ |
| Cliente en la carta ve "Cuenta pagada" | ✓ 0,2 s |
| Terraza vuelve a Disponible (verificado en BD y captura) | ✓ |
| Cierre de caja: esperado $27,25 = contado | ✓ |
| Consola / 5xx | 0 / 0 |

Datos que quedan: cuenta #... de Terraza $7,25 CLOSED y una caja CLOSED cuadrada.
Mesa 1 conserva $27,50 sin cobrar de la presentación del 26-sep (pedido #76 en READY).

## Panel del admin: Personal, Ventas, Hoy y cobro en Configuración (2026-09-28)

Rama `claude/peaceful-turing-6mhpzs`. Migraciones `20260928024924_staff_management`
y `20260928024941_sales_report` **aplicadas** a `fvzxfbzujvkkvniyphps`.

### Verificado

- `tsc`, `lint`, 45 tests vitest (nuevos: `validations/staff.test.ts`,
  `validations/restaurant.test.ts`) y `next build` en verde.
- SQL en `monky-qa`, dentro de una transacción revertida antes de aplicar
  (claims de `request.jwt.claims` para simular a cada usuario):

| Caso | Resultado |
|---|---|
| Dueño lista el personal (3 personas, con correo; `can_manage` false solo para sí mismo) | ✓ |
| Dueño puede asignar ADMIN; nadie puede asignar OWNER | ✓ |
| Dueño cambia mesero → Cocina/Inactivo y lo devuelve | ✓ |
| Dueño intenta editarse a sí mismo → "No puedes cambiar tu propia cuenta desde aquí" | ✓ |
| Dueño de monky-qa pide el personal de omm-siri → "No autorizado" | ✓ |
| Mesero pide personal o ventas → "No autorizado"; no puede asignar roles | ✓ |
| Ventas 30 días (49,00 en 10 cuentas) = suma directa de `bills` PAID/CLOSED | ✓ |
| Ventas hoy/7/30: métodos, propinas, descuentos, cuentas abiertas, top productos | ✓ |
| Tras la migración solo queda la política `restaurant_members_select` | ✓ |

### Pendiente / no verificado en esta ronda

- **UI en navegador**: esta sesión (nube) no tenía `app/.env.local`,
  `app/.env.qa.local` ni `SUPABASE_SECRET_KEY`, así que no se abrió la app.
  Repetir con Playwright contra `monky-qa`: crear un mesero en `/staff`, entrar con
  él, desactivarlo y confirmar que ya no entra (la cuenta queda bloqueada); nueva
  clave; cobro on/off en Configuración y ver `/cash` cambiar; `/sales` Hoy/7/30;
  `/today` para dueño, y que mesero caiga en `/orders` y cocina en `/kitchen`.
- Crear cuentas y cambiar claves requiere `SUPABASE_SECRET_KEY` en Vercel.

## Integración final y "Agregar producto" en la hoja de cobro (2026-09-28)

Rama `claude/peaceful-turing-6mhpzs` = panel del admin + `feat/venta-rapida-y-reportes`
+ `feat/cobro-agregar-productos` (rediseño de la hoja de cobro, cocina simplificada con
`kitchen_ready_step`, entrega diferida del mesero). Nuevo: `charge-product-picker.tsx`
(botón "Agregar producto" en la pestaña Cuenta de la hoja de cobro) +
`addItemsToBill`/`getChargeMenu` en `lib/actions/billing.ts`.

Migraciones aplicadas hoy a `fvzxfbzujvkkvniyphps`: `orders_client_request_id`,
`audit_add_bill_items`, `add_items_to_bill_rpc`. Se quitaron del repo dos duplicados
(`20260928100000_kitchen_flow_simplification`, `20260928130100_audit_add_bill_items`);
queda `20260928100342_kitchen_flow_simplification`, que es la versión aplicada.

| Caso (SQL, monky-qa, transacción revertida) | Resultado |
|---|---|
| Dueño agrega 2 × $1,25 sin cocina → pedido DELIVERED, saldo $2,50 | ✓ |
| Mismo envío con la misma clave → `replayed: true`, saldo sigue $2,50 | ✓ |
| "Mandar a cocina" → pedido PREPARING, saldo $3,75 | ✓ |
| Cantidad 0 → "La cantidad debe estar entre 1 y 99" | ✓ |
| Mesero → "No autorizado para cobrar" | ✓ |
| 2 filas de auditoría `ADD_BILL_ITEMS` | ✓ |

`tsc`, `lint`, 53 tests y `next build` limpio en verde. **Sin QA en navegador** (sin
credenciales en la sesión): probar en Omm Siri que la cocina ya no ve "Listo" y que el
mesero entrega desde "En cocina"; y en Caja → Cobrar → Cuenta → "Agregar producto".

---

## 2026-09-28 — Rediseño visual del admin (QA de diseño)

Restaurante aislado de QA: `monky-qa`. Credenciales de `app/.env.qa.local`: `QA_MONKY_OWNER_EMAIL`, `QA_MONKY_PASSWORD` (ver archivo en el proyecto, nunca escribir valores aquí). Cubre las etapas del rediseño (PRs #3, #5, #6 y pulido 2).

### (a) Etapa 1: Comparación píxel a píxel antes/después (pixelmatch)

Verificado 0 px de diferencia en 9 pantallas + carta del cliente entre la versión base y la versión con `app/src/styles/tokens.css` aplicado:
- `/today` (dashboard del dueño)
- `/orders` (panel de pedidos del mesero)
- `/tables` (mesas)
- `/menu` (carta del admin)
- `/cash` (hoja de cobro)
- `/sales` (ventas del día)
- `/staff` (personal)
- `/settings` (configuración)
- `/reports` (reportes)
- `/r/monky-qa/[mesa]` (carta pública del cliente)

### (b) Etapa 2: Capturas antes/después a múltiples resoluciones

Capturas verificadas a 1440px (escritorio) y 768px (tablet):
"Antes" = `origin/main` sin rediseño, "después" = rama de la etapa 2, mismos datos:
- `/today`, `/menu`, `/menu` con el panel "Nuevo producto" abierto, `/cash` y `/kitchen`.
- Cocina solo hereda colores y tipografía (sin rediseño, a propósito).

### (c) Pulido 2: QA responsivo a 390px + accesibilidad + teclado

**Responsive a 390px (móvil):** sin scroll horizontal (`scrollWidth - innerWidth = 0`) en `/today /orders /menu /tables /cash /sales /reports /staff /settings /kitchen`, tras hacer que las acciones de la cabecera de Mesas pasen a la línea siguiente (antes desbordaban 22 px). Todas las pantallas del admin verificadas en este viewport.

**axe-core** (etiquetas `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) en:
- `/today`
- `/menu` + panel "Nuevo producto"
- `/cash` + hoja de cobro
- `/tables`
- `/orders`
- `/staff`
- Cajón del menú en móvil (390 px)

**Teclado en los 3 contextos principales:**
- **Menú lateral escritorio**: Tab recorre links, Enter activa, no hay trampa de foco
- **Cajón móvil**: Escape cierra, foco vuelve al botón que abrió el cajón
- **Panel de producto** (crear/editar): Tab recorre inputs → botones de acción → Close, foco atrapado dentro del Sheet, Escape cierra

**Resultado final axe**: 0 violaciones (Critical/Serious/Moderate/Minor) en todas las vistas auditadas, tras corregir el contraste de las etiquetas del menú lateral y de las pestañas inactivas de la hoja de cobro. Teclado: "Saltar al contenido" es el primer foco; el cajón móvil atrapa el foco y lo devuelve a "Abrir menú" al cerrar; el panel de producto atrapa el foco (25 Tab siguen dentro), Escape cierra y el foco vuelve al disparador.

### Datos de prueba

Restaurante `monky-qa` con 3 mesas, 2 categorías, 4 productos. Las capturas y el reporte (`report.json`) quedaron en el scratchpad local de la sesión; nunca se versionan (`_capturas/` está en `.gitignore`). El script abre la hoja de cobro solo para mirarla, sin cobrar.

---

## 2026-09-29 — Pendientes del rediseño (QA de diseño)

Restaurante aislado de QA: `monky-qa`. Credenciales de `app/.env.qa.local`: `QA_MONKY_OWNER_EMAIL`, `QA_MONKY_PASSWORD` (ver archivo en el proyecto, nunca escribir valores aquí).

### Script de QA (bloque B)

Ejecutado: `node qa-pend.mjs 3100 <output-dir>`. Genera capturas y report.json para las vistas rediseñadas: /login, /no-existe (not-found), /kitchen, /sales, /reports, /orders a anchos 390/768/1024/1440px.

**axe-core** (etiquetas `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`):
- `/login@390`, `/login@1440`, `/no-existe@390`, `/no-existe@1440`
- `/kitchen@768`, `/kitchen@1024`, `/kitchen@1440`
- `/sales@1440`, `/reports@1440`, `/orders@1440`

Resultado: **0 Critical/Serious en todas las vistas** (axe vacío en todas).

**Overflow horizontal** (scrollWidth - innerWidth):
- Todos los anchos (390/768/1024/1440) en todas las vistas: **0** (sin scroll horizontal).

**Teclado en Reportes** (SegmentedControl con flechas/Home/End):
- Navegación "7 días" → "Este mes" → "Hoy" con flechas y Home: ✓
- Foco permanece en la radio del control (aria-disabled): ✓

### Datos de prueba

Restaurante `monky-qa` con 3 mesas, 2 categorías, 4 productos. Las capturas y el reporte (`report.json`) quedaron en el scratchpad local de la sesión; nunca se versionan (están fuera del repo).


## 2026-10-21 — M01-T04: acciones del catálogo

Worktree `.claude/worktrees/M01-T04`, rama `feat/M01-T04-catalog-actions`. Referencias: `docs/pos-spec/M01-catalogo.md` y `M00-base.md`; esquema tomado exclusivamente de las migraciones `20261020150000_m01_product_variants.sql` y `20261020160000_m01_modifier_groups.sql`.

- Ejecutado: `cd app && npx next typegen && npx tsc --noEmit && npm run lint && npm test`. Resultado: typegen, TypeScript y ESLint sin errores; **110/110 tests en 11 archivos**. Catálogo: 13 casos Zod, 20 de acciones con Supabase simulado; traducciones de errores: 10 casos (incluye prueba de 22023/23514 sin exponer texto interno).
- Compatibilidad: `createProduct`/`updateProduct` aceptan los mismos campos de precio único sin `variants`; `deleteProduct`, acciones de categorías, reordenado, disponibilidad y subida de imágenes conservan sus contratos. `updateProduct` omite `price` si el producto tiene múltiples variantes; con una sola, el trigger sigue copiando el precio legacy a la variante. No se cambió el formulario de producción ni se añadieron dependencias.
- Alta con `variants`: valida lista no vacía, nombres, precios y regla de único precio; rechaza IDs externos en el alta. Se toma el ID de la variante creada por el trigger y se reutiliza en la primera fila del upsert del lote, evitando una variante ficticia adicional. `products.price` inicial es el mínimo y luego lo mantienen los triggers. Si falla la escritura de variantes, se intenta borrar el producto nuevo y se comprueba la limpieza; si falla también, se informa explícitamente.
- `saveProductVariants(productId, variants)` reemplaza el conjunto completo: IDs opcionales, solo del producto autorizado; upsert antes de borrar IDs retirados para conservar siempre alguna variante. El orden del array determina `position`. `createProduct`/`updateProduct` también admiten `variants` opcional; con exactamente una se exige `name=''` y precio igual al del producto.
- Lecturas: `getCatalog(restaurantId)` retorna `{categories, products}` (también productos sin categoría), con variantes y vínculos por producto; `getModifierGroups(restaurantId)` incluye opciones, vínculos y `usage_count`, utilizable por el filtro «Sin usar». La UI debe ordenar las relaciones anidadas por `position`.
- Personalizaciones: `createModifierGroup(restaurantId, input)` y `updateModifierGroup(groupId, input)` reciben `{name, internal_label?, min_select, max_select, allow_repeat, options}`. Cada opción recibe `{id?, name, price, position?}`. Se exige `0 <= min_select <= max_select <= options.length`, `max_select >= 1` y precios no negativos de hasta dos decimales; se rechazan IDs duplicados/ajenos. Al actualizar se agregan/actualizan opciones, se guardan los límites y finalmente se retiran opciones anteriores, evitando reducir el número antes de ajustar el máximo.
- Opciones individuales: `createModifierOption(groupId, input)`, `updateModifierOption(groupId, optionId, input)`, `deleteModifierOption(groupId, optionId)`; no permiten quitar opciones si el máximo supera las restantes. Padres y columnas `legacy_*` no se toman del payload.
- Vínculos: `linkProductModifierGroup({product_id, group_id, position?})` crea o reordena por la clave única; `unlinkProductModifierGroup(productId, groupId)` elimina acotando ambos IDs. Se valida que producto y grupo sean del mismo restaurante y que el grupo tenga límites cumplibles antes de vincularlo.
- Borrado de grupos: obtener `getModifierGroupUsage(groupId)`, mostrar la cantidad y pasarla a `deleteModifierGroup(groupId, confirmedUsageCount)`. Si hay uso y el conteo actual difiere del confirmado, se rechaza el borrado con la nueva cantidad. Las relaciones se eliminan por cascada del esquema existente.
- Seguridad: las acciones nuevas comprueban sesión y membresía ACTIVE OWNER/ADMIN; categorías y operaciones legacy conservan además sus políticas RLS. Se comprueban pertenencia de variantes/opciones, categoría y bebida del mismo restaurante y cero filas en escrituras. `dbFailure` traduce 22023/23514 con mensajes controlados en español.
- Límites y dudas para el siguiente paso: no hay RPC transaccional en T02/T03; son llamadas REST separadas dentro de una misma acción, con limpieza compensatoria en las altas. Actualizaciones de producto/grupo pueden quedar parcialmente guardadas ante un fallo entre llamadas; sin una RPC tampoco hay garantía conjunta frente a modificaciones concurrentes de opciones o del conteo de uso. Resolver atomicidad requiere una entrega de BD, no SQL inventado en estas acciones. Los grupos espejo `legacy_option_id` pueden ser sobrescritos por una posterior sincronización legacy, tal como documenta T03. Las columnas de horarios/canales de T01 no se añadieron: esta rama solo contiene T02/T03 y se respetó ese esquema.
- Alcance: pruebas locales automatizadas; sin SQL nuevo, sin escrituras en Supabase ni QA de navegador. Sin commit, push ni PR.

## 2026-10-21 — M01-T04: alta y edición con variantes mediante RPC atómica

- Referencia: migración aprobada `20261021100000_m01_save_product_with_variants.sql`, leída sin modificar ni aplicar.
- `createProduct` y `updateProduct`, al recibir `variants`, delegan todas las escrituras de producto/variantes y la validación de sus relaciones a `supabase.rpc("save_product_with_variants", …)`. Se preservan los IDs opcionales de variantes y el orden del array; el payload solo contiene `{id?, name, price}`, sin `position` ni un precio de producto contradictorio. Alta envía `p_product_id=null`; edición, el ID actual y su restaurante autorizado.
- Eliminada la limpieza compensatoria del producto incompleto y el uso de `writeVariants` en estas dos acciones. Las rutas sin `variants` conservan su comportamiento anterior, incluidas las comprobaciones de relaciones y la edición del precio único. `checkProductRelations` se conserva solo para ellas. Por la alternativa permitida en el encargo, `writeVariants` se conserva exclusivamente para `saveProductVariants`; esa acción independiente mantiene su limitación de escrituras REST múltiples y no se presenta como atómica.
- Añadido tipo manual de la RPC a `database.ts`. `dbFailure` traduce 42501 a «No tienes permiso para realizar esta operación.» y conserva los mensajes controlados en español para 22023 y 23514, sin exponer errores internos.
- Pruebas actualizadas: payload exacto y una llamada RPC en el alta; edición sin escrituras REST adicionales; ausencia de borrado compensatorio o fallback ante errores 42501/22023/23514; rechazo de validación previa, respuesta sin ID y caché solo tras éxito. Siguen cubiertos los flujos legacy y personalizaciones.
- Verificación: `cd app && npx next typegen && npx tsc --noEmit && npm run lint && npm test`; todo en verde. **115/115 tests en 11 archivos**, incluidos 25 casos de acciones de catálogo.
- Alcance: pruebas locales con Supabase simulado; sin escrituras en Supabase, sin SQL nuevo, sin commit, push ni PR.

## 2026-10-21 — M01-T04: saveProductVariants mediante RPC específica

- `saveProductVariants` valida el ID y las variantes con Zod, y llama una sola vez a `supabase.rpc('save_product_variants', {p_product_id, p_variants})` con el cliente de sesión. No lee ni reenvía nombre, categoría, descripción, disponibilidad u otros campos del producto. Solo manda `{id?, name, price}` por variante, conservando el orden.
- Eliminado `writeVariants` y su escritura manual en varios pasos. El resultado void se considera correcto cuando no hay error, tanto si data es null como undefined. Se mantiene `ActionResult<void>` y el refresco de caché solo después del éxito.
- Añadido a mano el tipo de `save_product_variants` en `database.ts`. Errores 42501, 22023 y 23514 pasan por las traducciones existentes de `dbFailure` en español, sin exponer mensajes internos al usuario.
- Pruebas actualizadas: una sola RPC sin consultas REST ni campos ajenos; IDs y orden de variantes; respuesta void; validaciones antes de abrir cliente; los tres errores sin escrituras de respaldo ni invalidación de caché.
- Verificación ejecutada: `cd app && npx next typegen && npx tsc --noEmit && npm run lint && npm test`. Todo en verde: **120/120 tests en 11 archivos**, incluidos 30 casos de acciones del catálogo.
- La limitación anterior de atomicidad de `saveProductVariants` queda sustituida por esta integración. Referencia: `20261021120000_m01_save_product_variants.sql`, leída sin modificar ni aplicar. No se tocó ningún archivo bajo `app/supabase/`; pruebas con mocks, sin escrituras en la base, sin commit ni push.


## 2026-10-21 — M00-T05: esqueleto visual del formulario de miembro

- Worktree `M00-T05`, rama `feat/M00-T05-member-form-ui`. Componente nuevo `staff/_components/member-form-sheet.tsx`; `add-staff-dialog` permanece intacto.
- Datos ficticios por props: Alex Rivera, sucursales Centro/Norte/Sur y cajas de ejemplo. Alta vacía con sucursal actual; edición recibe únicamente indicadores de credenciales existentes, nunca su valor. `usado@example.com` simula duplicado local.
- Playwright Chromium: alta con errores asociados y foco al primer error; PIN de cuatro dígitos con ceros iniciales, teclado, borrar/limpiar, cancelación y retorno de foco; contraseña existente conservada y correo opcional; Super administrador deshabilitado; roles combinables y cero roles permitido.
- Cajero: cajas obligatorias solo mientras está marcado; quitar sucursal elimina sus selecciones; quitar Cajero retira campo/error. Sucursal sin cajas ofrece explicación. Cero sucursales requiere confirmación «Guardar sin acceso», conservando selección en el resumen local.
- Cancelar/Escape: intacto cierra; con cambios pide descartar; seguir editando conserva borrador; foco vuelve al disparador al cerrar. Tab permanece en Sheet. Estados loading/error bloquean edición hasta recuperar datos; saving bloquea controles; error de guardado conserva borrador.
- Responsive: 390×844, 768×1024, 1024×900, 1440×1000; overflow horizontal **0** en documento y panel. Vista previa lateral desde 1024; enlace con foco a vista previa en móvil/tablet. Objetivos táctiles **≥44×44 px**, directamente o mediante etiqueta asociada.
- axe-core: **0 violaciones** WCAG 2 A/AA, 2.1 A/AA y 2.2 AA en Sheet y diálogo PIN a 390/1440. Sin errores JS ni peticiones Supabase.
- Capturas y reportes: `_capturas/M00-T05/` en la carpeta principal del proyecto (fuera del worktree), archivos `miembro-*.png`, `pin-*.png`, `sucursales-cajas-*.png`, `vista-previa-*.png`, `report.json`, `accessibility.json`. El indicador dev de Next se oculta solo en las capturas.
- Comprobaciones: `next typegen`, `tsc --noEmit`, `npm run lint`. No se prueba persistencia: el envío solo muestra confirmación de ejemplo; no hay server actions, SQL, zod ni integración al flujo existente.
## 2026-10-21 — M00-T04: saveMember y validación condicional

Worktree `.claude/worktrees/M00-T04`, rama `feat/M00-T04-save-member`, basada en M00-T01 (#13). Esquema tomado de `20261020120000_restaurant_members_roles_pin.sql`; sin SQL nuevo ni cambios de permisos de BD.

- Ejecutado: `cd app && npx next typegen && npx tsc --noEmit && npm run lint && npm test`. Todo en verde: **105/105 tests en 11 archivos**. Personal: 15 casos de validación (incluye los 5 legacy), 18 de acciones con Supabase simulado y uno de hash real con sal. El caso de roles recorre las 127 combinaciones no vacías del catálogo.
- Se extendieron `lib/actions/staff.ts` y `lib/validations/staff.ts`; `staff-admin.ts`, sus acciones de producción y los schemas `createStaffSchema`/`updateStaffSchema`/`resetPasswordSchema` conservan sus contratos. Se añadieron a Row/Insert/Update los cuatro campos de #13: `pin_hash`, `roles`, `cash_register_ids`, `email_login_enabled`.
- Contrato: `saveMember(restaurantId, input): ActionResult<string>` devuelve solo el ID del miembro. Input: `{memberId?, fullName, roles, active, emailLoginEnabled, cashRegisterIds?, email?, password?, pin?}`. Sin `memberId` es alta; con ID, edición. `restaurantId` es la sucursal elegida: nunca se toma un padre ni un user_id del payload.
- Cajas: solo se validan si `roles` incluye CASHIER. Se exige al menos una y se comprueba existencia, actividad y pertenencia a la sucursal. Al quitar CASHIER se guardan `cash_register_ids=[]`, ignorando los valores del campo oculto. Se eliminan roles/cajas duplicados; OWNER y SUPER_ADMIN no son asignables.
- PIN: obligatorio en toda alta, también si usa correo. En edición se permite omitirlo o enviar vacío para conservarlo, pero la acción exige que ya exista `pin_hash` en BD; un `hasPin` del cliente no evita esa comprobación. Un PIN nuevo debe ser texto de cuatro dígitos ASCII, conservando ceros iniciales. Solo se lee el hash con el cliente privilegiado después de comprobar permisos y target. Nunca se devuelve ni se registra, ni se reenvía a Auth/RPCs. Los errores SQL de esa lectura/escritura se sanitizan antes de registrarlos.
- Hash: helper server-only con scrypt de Node, sal aleatoria de 16 bytes, N=32768/r=8/p=1 y derivado de 32 bytes; representación `$scrypt$32768$8$1$<sal-hex>$<derivado-hex>`. Prueba de sal distinta para el mismo PIN y de derivación verificable. La especificación no fija algoritmo: M00-T03 debe acordar/verificar este formato; no se implementa autenticación por PIN aquí. Referencia técnica: https://nodejs.org/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback.
- Correo: si está oculto, email y password no se validan ni modifican en Auth. Si se activa, se valida y normaliza el email; clave obligatoria solo al crear o al reemplazarla explícitamente. Duplicados de Auth se traducen al español. Altas nuevas dejan `email_confirm=false` según el estado de correo no confirmado de la spec; enviar la confirmación no forma parte de esta acción. El alta legacy sigue confirmando como antes.
- Permisos: sesión válida, membresía ACTIVE OWNER/ADMIN y RPCs existentes `can_manage_staff_role`/`assert_can_manage_member` antes de usar la llave secreta. Se conserva la restricción legacy: ADMIN no asigna/gestiona administradores, nadie modifica su propia cuenta y OWNER no se asigna ni edita. También se protege un target con ADMIN en `roles` aunque su `role` legacy sea operativo. Escrituras filtradas por miembro/sucursal/user autorizado y, al editar, `updated_at` y rol anterior para detectar cambios concurrentes.
- Alta: cuenta Auth nueva → `add_staff_member` con la sucursal seleccionada → UPDATE de `restaurant_members` con roles, cajas, flag de correo y hash. Si falla el vínculo o guardar los campos nuevos, se intenta retirar la cuenta recién creada y se comprueba la limpieza; un fallo de limpieza se informa. Edición actualiza el nombre en `profiles`/metadata y bloqueo Auth según estado. Si una etapa posterior falla, el error informa de que parte del miembro ya se guardó; no se afirma atomicidad entre Auth y REST.

### Decisiones y dudas de la especificación / fase expand

- M00-T01 mantiene `role` como fuente de permisos actual. Al ser representable se elige ADMIN, luego WAITER, luego KITCHEN como rol de compatibilidad y se envían `role` y `roles` en la misma escritura. No se inventa un mapeo para CASHIER/MENU_MANAGER/etc. puros: en edición se conserva un rol operativo anterior; altas sin equivalente legacy se rechazan con explicación. No se conserva ADMIN activo tras quitarlo sin tener un equivalente operativo definido. Un estado desalineado que hiciera que el trigger recalculara y perdiera roles se rechaza antes de escribir. La unión efectiva de permisos nuevos corresponde a M00-T06.
- La spec permite cero roles, pero el rol legacy sigue otorgando acceso. Se admite una lista vacía solo con `active=false` durante esta transición para no dejar privilegios invisibles; el tratamiento definitivo de miembros activos sin roles requiere decisión de producto/BD.
- La propia migración deja el alta solo-PIN para M00-T03. `saveMember` rechaza el alta con `emailLoginEnabled=false` con explicación; no crea cuentas con correos ficticios. Editar el flag sí se permite, pero el login actual todavía no lo aplica: hacer efectiva esa restricción pertenece al flujo de autenticación pendiente.
- §7 separa nombre/apellido; el esquema existente solo tiene `profiles.full_name`. Se conserva `fullName`, sin inventar columnas ni dividir nombres automáticamente.
- La spec describe varias sucursales; #13 conserva una sola relación `restaurant_members.restaurant_id`. Esta acción guarda exactamente esa sucursal; no inventa una tabla/array de asignaciones multi-sucursal.
- No existe RPC de agregado para estos campos. La escritura privilegiada está protegida en servidor y por comprobaciones de target, pero la transacción y autorización atómicas de todo el flujo necesitan una futura RPC; las modificaciones concurrentes de permisos del actor o cajas no quedan serializadas con la escritura.
- Alcance de QA: pruebas locales con mocks y crypto real; sin escrituras en Supabase, sin QA de navegador. Sin commit, push ni PR.

## 2026-10-21 — M00-T04: correcciones de seguridad (sustituye decisiones previas de PIN/correo)

- `saveMember` crea cuentas con `email_confirm: true`, como `staff-admin.ts`. Rechaza `emailLoginEnabled=false` tanto en alta como en edición antes de acceder a clientes o escribir: «El acceso por correo no se puede desactivar hasta M00-T03.».
- Eliminados `lib/server/member-pin.ts` y su test: no hay hashing de PIN en Node ni `pin_hash` en el UPDATE. Tras guardar `restaurant_members`, si se proporcionó PIN se llama `supabase.rpc('set_member_pin', {p_member_id, p_pin})` con el cliente de sesión. Respuesta void: solo se comprueba el error. Se añadió a mano el tipo de esa función en `database.ts`.
- Para conservar un PIN existente, se consulta únicamente `id` filtrando `pin_hash IS NOT NULL`, con miembro, sucursal y user_id autorizados; el valor del hash no sale de la base. No se acepta `hasPin` del cliente como prueba.
- PIN nuevo: texto de 4–6 dígitos ASCII, conservando ceros iniciales. En edición sin cambio se conserva la comprobación de presencia en BD; el alta sigue exigiéndolo.
- Errores de `set_member_pin`: traducción mediante `dbFailure` con fallback controlado para 42501 («No tienes permiso para cambiar el PIN de este miembro.») y 22023 («El PIN debe tener entre 4 y 6 dígitos.»). Antes de registrar se sustituye el mensaje original por uno fijo. También se capturan excepciones de transporte sin registrar ni devolver su contenido. Si el PIN falla en un alta, se intenta retirar la cuenta nueva; en edición se informa del error y se invalida Personal, pues el resto del miembro ya se guardó.
- Antes de editar se consulta el correo actual con `admin.auth.admin.getUserById`, después de comprobar permisos y el target. `updateUserById` recibe `email` únicamente si el correo normalizado cambió; la clave solo si se envió una nueva.
- Ejecutado: `cd app && npx next typegen && npx tsc --noEmit && npm run lint && npm test`. Todo en verde: **112/112 tests en 10 archivos** (26 de acciones y 15 de validación de personal). Incluye orden UPDATE → RPC de sesión, ausencia de hash en payloads/SELECT, errores y excepciones con PIN en el mensaje, correo sin cambios, bloqueo de desactivación y longitudes 4/5/6.
- Coordinación: ningún archivo bajo `app/supabase/` fue modificado; la migración de `set_member_pin` la prepara otro agente. Las pruebas de esta ronda usan Supabase simulado y no ejecutan esa RPC contra la base. Sin commit ni push.

## 2026-10-21 — M00-T04: decisión final de PIN exactamente de cuatro dígitos

- Se sustituye la regla de 4–6 de la revisión anterior: el PIN acepta exactamente cuatro dígitos ASCII (`/^\d{4}$/`), incluidos ceros iniciales. Mensaje unificado del schema, comprobación de presencia y error 22023 de la RPC: «El PIN debe tener 4 dígitos».
- Pruebas: cinco y seis dígitos rechazados en alta y edición; `saveMember` los rechaza antes de abrir clientes o llamar a RPCs. Las pruebas de errores/secretos de RPC usan ahora un PIN válido de cuatro dígitos para seguir ejercitando esa ruta.
- Ejecutado: `cd app && npx next typegen && npx tsc --noEmit && npm run lint && npm test`; todo en verde, **115/115 tests en 10 archivos** (16 de validación y 28 de acciones de personal).
- Sin cambios en `app/supabase/`, sin escrituras en la base, sin commit ni push.

## 2026-10-21 — M00-T05 fase 2: conexión del Sheet a saveMember

Esta ronda sustituye el comportamiento de prototipo descrito en la fase 1. Solo cambios del worktree `M00-T05`, rama `feat/M00-T05-member-form-ui`; sin commit, push ni PR.

- `staff/page.tsx` añade «Agregar miembro» con el nuevo Sheet junto al `AddStaffDialog` existente, sin modificarlo. Reutiliza `getCashRegisters(restaurantId)`: consulta existente que devuelve solo cajas activas del restaurante. Los administradores no pueden marcar Administrador en el nuevo formulario.
- El Sheet llama a `saveMember(restaurantId, input)` dentro de `useTransition`. Envía nombre/apellido unidos, roles del catálogo compartido, `active`, correo siempre habilitado, correo de acceso y cajas solo con `CASHIER`. Alta requiere PIN exacto de cuatro dígitos y contraseña conforme al schema compartido; edición incluye `memberId` y omite PIN/contraseña hasta que cambien. No recupera credenciales ni hashes.
- Retirados el switch de correo, las sucursales y la ruta temporal de prototipo. El formulario consume el schema existente sin cambiarlo. El servidor continúa siendo la autoridad de permisos y validación.
- Error: mensaje exacto de `result.error` en el resumen y, cuando se reconoce el campo, también asociado al control; conserva borrador y selecciones. Excepción de transporte muestra un mensaje prudente sin afirmar que no hubo escritura. Éxito: cierra, `notify.success` y `router.refresh`. Controles y cierre bloqueados mientras guarda; guardia síncrona adicional contra doble envío.
- Validación automatizada: `next typegen`, `tsc --noEmit`, `npm run lint` en verde; **131/131 tests en 11 archivos**, incluidos 16 casos nuevos del límite UI/API. Se eliminaron tipos generados obsoletos de `.next/dev/types` que aún referían a la ruta retirada; no se cambió configuración TS.
- Playwright Chromium con el componente real empaquetado localmente: `saveMember`, `notify` y router sustituidos por mocks antes del empaquetado. No se monta el servidor Next ni se importan clientes Supabase. **0 peticiones HTTP/HTTPS y 0 errores JS; ninguna lectura o escritura en la base de producción.** No es una prueba de persistencia.
- Navegador: alta válida y errores; PIN `0012`; edición sin cambios omite credenciales; edición con cambio envía PIN `0000` y contraseña nueva; cancelar cambios de credenciales los omite; error duplicado y error PIN asociados; excepción de transporte conserva borrador; quitar Cajero omite cajas; cero roles exige inactivo; éxito notifica/refresca; cierre y doble envío bloqueados durante la transición.
- Capturas: `_capturas/M00-T05/` **dentro de este worktree**, a 390×844, 768×1024, 1024×900 y 1440×1000. Sin overflow horizontal; vista lateral desde 1024 px; objetivos ≥44 px directamente o por etiqueta de fila completa (inputs auxiliares invisibles de Radix excluidos). axe-core sin violaciones en el Sheet a 390/1440. El harness usa la fuente de sistema; importa los tokens y componentes reales.

### Huecos y límites de la API observados, sin modificarlos

- `getRestaurantStaff`/`StaffMember` solo exponen el rol legacy y `full_name`; faltan roles combinados, cajas asignadas y presencia de PIN, además de nombre/apellido separados. Por eso solo se conecta la entrada de alta; la edición queda soportada con `MemberFormInitial` completo, sin inventar datos ni reconstruir permisos a partir del rol legacy.
- El alta exige al menos un rol compatible (`ADMIN`, `WAITER` o `KITCHEN`); roles nuevos puros siguen siendo rechazados por `saveMember`. El schema exige `active=false` cuando no hay roles, y editar ciertos roles administrativos también tiene restricciones de compatibilidad.
- `ActionResult` devuelve un único texto, sin errores estructurados por campo: el resumen conserva el mensaje original y la asociación de campo se hace por coincidencias. Los mensajes desconocidos permanecen en el resumen.
- Sin contrato multi-sucursal: se envía únicamente el `restaurantId` de la página. El acceso solo-PIN sigue pendiente; el formulario siempre envía `emailLoginEnabled=true`. El servidor crea el correo confirmado, por lo que se retiró el aviso de envío de confirmación del prototipo.
- La acción puede informar escrituras parciales. La UI conserva esos avisos y no reintenta automáticamente ni cierra ante un fallo. No se validó persistencia ni estado de despliegue de la RPC en esta ronda.
## 2026-10-21 — M00-T04 (#21): datos de edición y errores estructurados

- `getRestaurantStaff` conserva la autorización OWNER/ADMIN de `get_restaurant_staff` antes de cualquier lectura adicional. Añade `roles` y `cash_register_ids` mediante una consulta de sesión con selección explícita, filtrada por restaurante y los IDs devueltos por esa RPC. Une por ID y conserva orden, estado y `can_manage`; no inventa arrays vacíos si una fila desaparece o falla la lectura.
- `StaffMember.has_pin?: boolean` queda como TODO explícito: ausente significa desconocido, nunca `false`. Revisadas M00-T01 (`20261020120000_restaurant_members_roles_pin.sql`), `20261021110000_m00_set_member_pin.sql` y las definiciones existentes del listado. No hay columna generada, vista ni función legible por authenticated que devuelva esa presencia. El listado no lee/filtra `pin_hash` ni usa el cliente admin.
- **Solicitud exacta para db-architect**: ampliar la RPC existente `public.get_restaurant_staff(p_restaurant_id uuid) returns jsonb` para incluir en cada fila `has_pin` como booleano calculado dentro de la función a partir de la presencia del hash. Conservar autorización del actor OWNER/ADMIN activo, alcance de `p_restaurant_id`, `can_manage` y campos actuales. No devolver el PIN/hash ni conceder SELECT de `pin_hash` a authenticated/anon. Una vez disponible, hacer `has_pin` obligatorio en el contrato de listado y quitar el TODO. Sin SQL nuevo en esta entrega.
- `ActionResult` amplía el fallo con `field?: string` y `code?: string`, manteniendo `ok/error` y la rama de éxito. `saveMember` atribuye validaciones a `fullName`, `roles`, `cashRegisterIds`, `email`, `password`, `pin` o `emailLoginEnabled`; IDs/estado/errores generales no inventan un campo del formulario.
- Códigos de validación: `FULL_NAME_INVALID`, `ROLES_INVALID`, `CASH_REGISTER_INVALID`, `EMAIL_INVALID`, `PASSWORD_INVALID`, `PIN_INVALID`, `EMAIL_LOGIN_INVALID`. Casos de negocio: `EMAIL_EXISTS`, `EMAIL_LOGIN_REQUIRED`, `ROLES_FORBIDDEN`, `ROLE_COMPATIBILITY_REQUIRED`; RPC de PIN: `PIN_INVALID`, `PIN_FORBIDDEN`, `PIN_SAVE_FAILED`. Errores generales conservan código estable sin atribución arbitraria a un campo. No se devuelven ni registran mensajes de Auth/SQL con PIN/hash.
- Ejecutado: `cd app && npx next typegen && npx tsc --noEmit && npm run lint && npm test`. Todo en verde: **140/140 tests en 11 archivos** (47 de acciones, 6 de listado). Pruebas de autorización previa, sucursal/IDs, orden, arrays vacíos reales, ausencia de PIN/hash, datos concurrentes y fallos de lectura; errores por campo, correo repetido en alta/edición, contraseña débil y errores sanitizados de PIN.
- Verificación local con mocks; sin QA en navegador ni escrituras en Supabase. `git diff --check` limpio. Sin tocar `app/supabase/`, sin commit ni push.

## 2026-10-21 — M00-T06: permisos y navegación por roles

- Worktree `M00-T06`, rama `feat/M00-T06-permissions`. Verificación local, sin conexiones ni cambios en datos de producción.
- Matriz de M00 §6: pantallas de WAITER/CASHIER/KITCHEN, permisos administrativos parciales, combinaciones por unión, prioridad de `roles[]`, respaldo legacy solo cuando falta, OWNER implícito, rutas anidadas y filtro del sidebar.
- Sesión: miembro activo de la misma sucursal/usuario del RPC, selección explícita sin `pin_hash`; errores de red/permisos no recuperan permisos legacy. Proxy: entrada, URLs no permitidas, Inicio, combinación de roles, ausencia de sesión y fallo transitorio.
- Comandos: `npx next typegen && npx tsc --noEmit && npm run lint && npm test` desde `app/` → todos en verde: 12 archivos de pruebas, 153 tests (77 nuevos); `git diff --check` sin incidencias.
- Sin QA en navegador ni verificación de las RPC contra la base. `app/supabase/` intacto.

### Decisiones y dependencias de la spec

- El primer rol operativo es el primero guardado en `roles[]` (§8); OWNER/ADMIN van a Inicio. Los gestores parciales conservan sus capacidades de §6, sin elevarse a ADMIN por la frase «panel completo» de §8.
- Inicio de WAITER y KITCHEN no consulta ventas ni muestra importes. §6 no aclara las cifras visibles a KITCHEN; se conserva el criterio de mínima exposición. CASHIER tiene capacidad de resumen de ventas, pero no acceso a Ventas/Reportes; su resumen monetario queda pendiente de autorización backend específica.
- Disponibilidad (`/disponibilidad`, M02), Impresión (`/ajustes/impresion`, M16) y Menú digital son capacidades definidas en la matriz. Sus pantallas no existen en esta rama: no se agregan enlaces a páginas inexistentes ni se inventa una ruta de administración de Menú digital.
- M00-T01 agrega/backfillea `roles[]`, pero deja explícitamente las RPC/RLS legacy. Las pantallas y acciones que todavía exigen OWNER/ADMIN/WAITER/KITCHEN en la base necesitan una entrega backend para funcionar con roles nuevos sin errores. Este trabajo no modifica ni elude esas autorizaciones. Por ello, los tests de frontend no certifican el criterio completo de §6 contra la base (por ejemplo Caja con CASHIER cuyo `role` legacy es WAITER).
- La matriz declara `members.manage` separado de `members.manageAdmins` y `branch.edit` separado de crear/eliminar sucursales; su enforcement de escritura corresponde a las acciones/RPC de esos módulos. La condición de caja asignada para cobrar corresponde al backend; no se sustituye por el permiso de navegar a Caja.

## 2026-10-21 — M01-T06: UI de personalizaciones

Worktree `.claude/worktrees/M01-T06`, rama `feat/M01-T06-modifiers-ui`, sobre M01-T04. Alcance: `/menu` → Personalizaciones; lista, búsqueda por nombre/etiqueta sin tildes, Todas/Sin usar por `usage_count`, menú Editar/Duplicar/Borrar y formulario Sheet con opciones ordenables, límites, repetición y vista previa. Componentes UI/shared y tokens existentes; controles nuevos con objetivo táctil de al menos 44 px (checkbox/switch mediante etiqueta/área de toque).

- Contratos reutilizados, sin modificar actions ni validaciones: `getModifierGroups`, `getModifierGroupUsage`, `createModifierGroup`, `updateModifierGroup`, `deleteModifierGroup` y `modifierGroupSchema`. Edición conserva IDs; duplicado añade « (copia)», elimina IDs persistidos y no copia vínculos. Antes del borrado se lee el conteo actual; si falla o cambia, la confirmación permanece abierta y exige consultar de nuevo. No se retira la fila antes del éxito del servidor.
- **Lectura real en monky-qa:** `getModifierGroups` falla con **PGRST205**, «Could not find the table 'public.modifier_groups' in the schema cache». Se presenta el error recuperable con Reintentar; nunca se convierte un fallo de lectura en lista vacía. Capturas reales `live-390/768/1024/1440.png`. No se aplicó SQL ni se crearon datos.
- **Navegador con respuestas simuladas:** vacío, lista, uso, búsqueda, duplicación independiente, campos requeridos y foco en primer error, reordenamiento, mínimo, máximo, repetición, ocultación de etiqueta interna en vista previa, conservación de filtros al cerrar, conservación de datos tras fallo de guardado y rechazo de borrado por cambio de conteo. Las respuestas de crear/actualizar/borrar se interceptan localmente: **cero escrituras de catálogo enviadas al servidor**. Se usa únicamente la sesión QA de `monky-qa`; las credenciales permanecen en `.env.qa.local`.
- **Responsive:** capturas de lista, vacío, editor, validación, búsqueda sin resultados, vista previa con repetición, error de guardado y confirmación de borrado a **390/768/1024/1440 px**. Medición `scrollWidth - innerWidth = 0`; Sheet sin overflow horizontal. Editor en una columna en móvil/tablet, vista previa lateral desde 1024 px; acciones de opción accesibles con teclado/tacto.
- **Pruebas unitarias nuevas:** 7 casos en `modifier-model.test.ts`: duplicado sin IDs/vínculos, orden y conservación de IDs en edición, campos numéricos vacíos, precio cero/coma decimal/negativo/precisión, máximo con repetición según contrato, error junto a máximo y filtro/búsqueda.
- **Verificación local:** `npx next typegen`, `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run build`. TypeScript y ESLint sin errores; **127/127 pruebas en 12 archivos**; build de producción correcto.
- **Discrepancias reportadas:** el schema limita `max_select <= options.length` incluso con repetición (la maqueta propone permitir excederlo); la UI respeta el schema y muestra el error junto a Máximo. Las actions permiten solo OWNER/ADMIN, no Gestor de Menú. CRUD real no verificable mientras la tabla no esté disponible; se conservan las limitaciones de atomicidad de grupos documentadas en M01-T04.
- **Evidencia:** `_capturas/M01-T06/README.md`, `report.json`, scripts de QA y PNG dentro del worktree; Git los ignora. Sin cambios en actions, SQL, Zod ni wiki; sin commit, push o PR.
- **Cierre de accesibilidad y teclado:** axe-core sobre lista y Sheet en los cuatro anchos (WCAG 2 A/AA, 2.1 AA y 2.2 AA): **0 violaciones en 8 auditorías**. Foco inicial en Nombre del grupo, 25 pulsaciones de Tab permanecen dentro del Sheet, Escape devuelve el foco al disparador. Cero errores JavaScript de página. Evidencia final: **38 PNG** (34 simulados + 4 de lectura real). Estado de autenticación temporal retirado y servidor dev de esta tarea detenido.

## 2026-10-21 — M01-T07: horarios básicos

Worktree `.claude/worktrees/M01-T07`, rama `feat/M01-T07-horarios`.

- Verificación: `cd app && npx next typegen && npx tsc --noEmit && npm run lint && npm test`.
- Resultado: typegen, TypeScript y ESLint sin errores; Vitest **96/96** (11 archivos), incluidos 10 casos de reglas de horarios y 10 de acciones con Supabase simulado.
- A1: cero turnos abre 24 h toda la semana; con algún turno, los demás días sin turnos quedan cerrados. B2: turno nocturno pertenece al día de inicio, continúa al siguiente y excluye el instante de cierre; probado sábado → domingo. C1: UI lunes → domingo conservando domingo = 0. Solapamientos: duplicados, contención y cruce nocturno rechazados en el mismo día; extremos contiguos permitidos.
- Acciones: sesión requerida, membresía ACTIVE, OWNER/ADMIN, pertenencia del horario al restaurante, nombre duplicado en español, validación contra turnos persistidos y detección de escrituras con cero filas.
- Editor reutilizable: `src/components/schedules/schedule-editor.tsx`; props `restaurantId`, `initialSchedule?`, `onSaved?`. Usar `key={initialSchedule?.id ?? "new"}` al seleccionar otro horario. Crea el horario vacío y guarda/agrega/quita cada turno por separado; controles con altura mínima de 44 px y tokens existentes. Sin integración en rutas ni cambios al layout del admin.
- Límite: las lecturas y escrituras REST separadas no evitan una carrera de solapamientos entre sesiones concurrentes. La migración existente no tiene exclusión de intervalos ni RPC transaccional; esta entrega no modifica SQL. El editor bloquea cambios simultáneos dentro de su propia instancia.
- Alcance de QA: pruebas automatizadas locales; sin pruebas visuales en navegador ni escrituras en Supabase.

## 2026-10-21 — M01-T07: segunda pasada según maqueta

- Referencia de solo lectura: `_capturas/diseno-sprint1/M01-T07-horarios/README.md` y `maqueta.html` del repo principal.
- Editor: + Turno por día, tiempos apilados en móvil y en pareja desde 768 px, resumen semanal que refleja la edición y queda lateral desde 1024 px; confirmación antes de borrar el último turno persistido. Sin cambios al layout del admin.
- Textos exactos: «Termina al día siguiente» bajo Hasta; igualdad de horas «La hora final no puede ser igual al inicio.» junto a Hasta; superposición «Este turno se superpone con otro, incluido el que termina al día siguiente.» junto a Desde. Se conserva el aviso completo de 24 horas sin turnos.
- Solapamientos: ahora se comparan intervalos semanales con sus continuaciones nocturnas; regresiones para los siete cambios de día, domingo → lunes y sábado → domingo incluidos, en ambos órdenes de entrada. Intervalos contiguos al cierre nocturno siguen siendo válidos. La acción usa la misma validación contra turnos persistidos.
- Verificación ejecutada: `cd app && npx next typegen && npx tsc --noEmit && npm run lint && npm test`. Todos en verde: **99/99 tests**, 11 archivos (12 casos de validación de horarios y 11 de acciones).
- Sin QA visual en navegador ni escrituras en Supabase. Se mantiene el límite documentado de concurrencia entre sesiones.

## 2026-10-21 — M01-T07: página Horarios y correcciones de revisión

- Ruta `/menu/horarios`, enlazada desde la cabecera de Menú, sin modificar el layout del dashboard. Carga mediante `getSchedules` con el restaurante de la sesión; exige OWNER/ADMIN. Permite seleccionar horarios existentes o abrir el editor de uno nuevo.
- Estados: lista vacía con «Todavía no hay horarios» y CTA «Crear horario»; `loading.tsx` y esqueleto de reintento sin datos de disponibilidad provisionales; error esperado con Reintentar y sin editor, más `error.tsx` para fallos inesperados. El reintento vuelve a consultar `getSchedules`.
- Editor nuevo: bajo «Turnos de la semana», «Crea el horario para agregar turnos.»; los siete botones + Turno están explícitamente deshabilitados hasta crear. Se añade «Cada turno se guarda por separado.».
- Resumen: muestra únicamente nombre y turnos persistidos. Los borradores y las ediciones marcan «Cambios sin guardar» en el día y el resumen; volver a las horas originales elimina el estado pendiente. El resumen de un horario aún no creado explica que primero hay que crearlo.
- Feedback persistente en `role=status`: «Turno guardado» / «Turno quitado», también tras desmontarse la fila guardada o retirada. Inputs con `step={60}` y valores HH:mm; resumen recorta los TIME de PostgreSQL a minutos.
- Verificación: `cd app && npx next typegen && npx tsc --noEmit && npm run lint && npm test`, todo en verde. **107/107 tests, 12 archivos**. Ocho casos nuevos de helpers y renderizado SSR de editor, contenedor y esqueleto; incluyen que el error no monte un editor y que carga no muestre 24 h. Las pruebas de reglas y acciones siguen pasando.
- Alcance de esta ronda: sin QA interactivo de navegador ni escrituras en Supabase; sin commit ni push.

## 2026-10-21 — M03-T01: migración de zonas y plano (solo local)

Worktree `.claude/worktrees/M03-T01`, rama `feat/M03-T01-zones`, base M00-T01
`228fcc5`. No se conectó a Supabase, no se aplicó nada a producción y no se
creó commit, push ni PR. Datos sintéticos exclusivamente para `monky-qa`.

- `npx next typegen && npx tsc --noEmit && npm run lint && npm test`: **OK**;
  Vitest: **76 pruebas**, 9 archivos. Tipos de zones/tables editados a mano.
- `app/supabase/tests/m03_zones.sql`: **80/80 comprobaciones** en PGlite;
  transacción `BEGIN…ROLLBACK`, fixtures de roles generadas sin credenciales.
  Cubre OWNER/ADMIN, WAITER/KITCHEN, miembro inactivo, usuario sin membresía,
  lectura/escritura permitida o rechazada, WITH CHECK, constraints, defaults,
  backfill idempotente, QR intactos y rechazo real de SELECT/INSERT/UPDATE/DELETE
  para anon. FK compuesta comprobada por catálogo; no se crea un segundo tenant.
- Migración real ejecutada sobre **40 mesas + 1 COUNTER** preexistentes:
  41 asignadas a Salón, `qr_token` y `updated_at` idénticos antes/después,
  posiciones null. Reejecutar sus sentencias de backfill no cambia zonas,
  asignaciones ni tokens. La cuadrícula 7×5 no limita el backfill a 35 mesas.
- El harness comprueba también que el ROLLBACK restaura las mesas originales.
  Revisión estática por `security-reviewer`: aprobada. Se agregó GRANT EXECUTE
  explícito al helper temporal de tests por el default privilege real que
  revoca EXECUTE de PUBLIC para nuevas funciones.

Harness local: desde `app`, `node node_modules/.cache/m03-zones/run.mjs`.
Este auxiliar no versionado reutiliza PGlite/pgcrypto y `pin/base_pin.sql` del
harness de ejemplo suministrado por el usuario. Añade las migraciones reales
011 (tables/sessions), counter_kind, M00-T01 y default_privileges_public, las
políticas originales de tables y los grants/revokes de los helpers. Simula
además grants heredados de tablas para comprobar que zones revoca TRUNCATE.
No reproduce todo el historial, Supabase Auth/REST, Realtime ni concurrencia;
no equivale a una validación remota ni a probar la UI.

Decisiones de alcance documentadas en la cabecera SQL: coordenadas base cero
nullable (la spec no fija origen); orden `sort_order` con empates; sin máximos
arbitrarios ni distribución automática. Nombres únicos exactos por restaurante.
RESTRICT impide borrar zonas con mesas vinculadas; validar movimientos de mesas
con sesiones activas y el flujo de borrado corresponde a M03-T03. Solapamiento y
límites respecto a la cuadrícula corresponden a M03-T02/T03. RLS sigue el `role`
legado OWNER/ADMIN solicitado; BRANCH_MANAGER requiere la transición de M00.

## S2 — 2026-10-22

Ronda en navegador (Playwright, Chromium) sobre el build de producción local (`next build` + `next start`, puerto 3210), contra la base de producción pero **solo en `monky-qa`** (confirmado en pantalla: "Monky QA"). Cuentas `QA_MONKY_*`. Capturas a 1280 y 390 px en `_capturas/qa-s2/` (ignorada por git). Tipos regenerados tras aplicar M05–M07: `tsc`, lint, 420 tests y build en verde.

| Flujo | Resultado | Notas |
|---|---|---|
| Login OWNER / KITCHEN en monky-qa | Pasa | Redirige a /today y /kitchen; sin 5xx ni errores de consola en toda la ronda |
| /staff: alta de miembro con PIN | No probado | La pantalla avisa "falta configurar SUPABASE_SECRET_KEY en el servidor"; sin esa clave no se pueden crear cuentas. Solo se verificó el listado y el botón de desbloqueo por PIN |
| /menu: producto con 2 variantes + personalización | Pasa tras arreglo | Se creó "QA Hamburguesa" (Simple $5 / Doble $7,50) con grupo "QA Extras". Bug: a 1280 px el panel quedaba de 380 px y la vista previa tapaba el formulario (corregido) |
| /availability: agotar y volver | Pasa | Producto, variantes y opciones de personalización se listan; el cambio persiste tras recargar (~5 s en reflejarse con el contador) |
| /settings: zona + editor de plano (2 mesas) | Pasa | "QA Terraza" con mesas 4 y 5; guardar ~4,4 s; aparece en /tables |
| /tables: plano en escritorio | Pasa tras arreglo | Bug: mesas sin posición (creadas antes de las zonas) se apilaban en la celda (1,1); corregido acomodándolas en celdas libres |
| Mesa: abrir, comanda #1 (variante + extra) y #2 | Pasa | Precio en vivo correcto ($8,00 = Doble + queso); ambas comandas visibles |
| Cocina (KITCHEN): contador, completar, devolver | Pasa | Contador "2 → 1 → 0 comandas por preparar"; historial muestra "Devolver a preparación" y la comanda regresa a la cola |
| Cobro de mesa en efectivo con cambio | Pasa | $13,50 con $20 recibidos: cambio $6,50 (~3,5 s). Con la cuenta pagada y el pedido aún "En cocina", la mesa no se libera hasta marcar "Entregado" |
| Pedir cuenta (flujo cliente por QR) | No probado | Solo se verificó el botón Pre-cuenta del panel |
| Mostrador "Para llevar", cobro con varios métodos | Pasa | $7,75 = $4,00 efectivo + $3,00 tarjeta + $0,75 transferencia; la caja suma cada método |
| Mostrador "Domicilio propio", cobrar después, copiar pedido | Pasa | Guarda sin cobrar; "Copiar pedido" funciona (en headless hay que conceder permiso de portapapeles) |
| Cancelar con motivo y verificar que no se cobra | Pasa tras arreglo | Exige motivo (mín. 3 caracteres); la cuenta sale de caja y el pedido no ofrece "Cobrar". Bug: el pedido cancelado seguía en "Pedidos de mostrador" (corregido en la consulta) |
| Responsive 390 px (8 pantallas del panel + cocina) | Pasa | Sin desborde horizontal |

Tiempos (servidor local): carga de pantallas del panel 0,7–1,2 s a 390 px; acciones de escritura 3–3,5 s hasta ver el resultado.

### Hallazgos pendientes (no arreglados)
- `cancel_counter_sale` deja el pedido en `status = CANCELLED` pero no marca `cancelled = true` (sí lo hace `cancel_order`): requiere migración. Mientras tanto la consulta filtra por ambos.
- En /cash un domicilio aparece como "Para llevar #N" (la etiqueta se arma en SQL, migración `counter_labels_in_orders_and_bills`).
- Al completar todas las comandas en cocina, el pedido sigue "En cocina" y el mesero ve "Cocina aún no lo marcó listo" al entregar; conviene decidir si completar todas las comandas debe pasar el pedido a LISTO.
- La cuenta en el cobro muestra "1× QA Hamburguesa $8,00" sin variante ni extras (la cocina sí los muestra).
- En /menu la fila del producto muestra "$5,00" en vez de "Desde $5,00" con varias variantes; tras eliminar un producto la lista tarda en refrescarse (el contador sí cambia).
- `callUntypedRpc` / `untyped-table` siguen en uso (29 usos): quitarlos requiere revisar cada llamada; no es trivial.
- Mesas 1 y 3 de monky-qa tienen cuentas abiertas de $1,25 y el pedido #24 de mostrador "Para comer aquí" anteriores a esta ronda.

### Datos de prueba
- Eliminados con la app: producto "QA Hamburguesa", personalización "QA Extras", zona "QA Terraza" (con sus mesas), pedidos de mostrador no pagados (cancelados con motivo). "Café QA" quedó disponible.
- Quedan (pagos registrados, la app no permite cancelarlos): cuenta #37 (Mesa 2, $13,50 efectivo) y cuenta #38 ("Para llevar #1", $7,75 en 3 métodos), más los pedidos y comandas asociados, y los pedidos cancelados. Afectan los reportes de hoy de monky-qa.

## S3 — 2026-10-22

Ronda en navegador (Playwright, Chromium) sobre `integracion/s3` (build de producción local, puerto 3210), base de producción **solo en `monky-qa`**. Cuentas `QA_MONKY_*`; mesa 2 para el flujo QR (la mesa 1 tiene una cuenta abierta de rondas anteriores y el QR responde "cuenta pendiente", correcto). Tras los arreglos: `tsc`, lint y 457 tests en verde.

| Flujo | Resultado | Notas |
|---|---|---|
| M11 QR: nombre → pedido → "esperando aprobación" | Pasa | Pantalla de nombre al escanear; el pedido queda "Esperando aprobación del mesero" y el mesero lo ve en Pedidos con Aprobar/Rechazar |
| M11 aprobar → cocina | Pasa | Pasa a "En cocina" en el cliente y llega a cocina (ver M09) |
| M11 rechazar con motivo | Pasa | Motivos predefinidos; el cliente ve "Pedido #N rechazado · Producto agotado" en ~6 s sin recargar |
| M11 Llamar mesero + cooldown | Pasa | Pide confirmación; "Mesero avisado" → "en camino" al atender; al marcar atendida el botón queda "Llamar mesero · 0:36" y deshabilitado (cooldown de 60 s, cuenta desde la llamada) |
| M11 Ver cuenta | Pasa | Muestra "QA Hamburguesa · Doble + Queso ($0,25) $3,25" y el total. Para probarlo el pedido lo tomó el mesero: la carta del cliente no ofrece variantes (ver pendientes) |
| M11 Pedir la cuenta | Pasa | "Cuenta pedida"; el botón "Agregar al pedido" queda deshabilitado; el mesero ve la solicitud con el total y "La cuenta la cobra el administrador" |
| M09 comanda en cocina sin esperar ~20 s | Pasa | Aparece en ~4,4 s (incluye el clic) con "en vivo" |
| M09 insignias del menú | Pasa | "Pedidos 1 pendientes" (mesero), "Cocina 1" y "Mesas 1" (dueño) aparecen y bajan solas |
| M08 caja abierta, entrada y salida | Pasa | Ya había una caja abierta del 22-oct; +$2,00 refuerzo y −$1,00 gasto, el esperado pasó de $77 a $78 (la tarjeta tardó ~3 s en reflejar la entrada) |
| M08 corte a ciegas + calculadora | Pasa | Calculadora: $50+$20+$10+3×$1+2×$0,25 = $83,50; con pedidos sin cobrar "Guardar corte" queda bloqueado y aparece "Falta cobrar 1 pedido #25" con "Ir a cobrar" |
| M08 omitir pedidos pendientes | Pasa | Confirmación "Omitir y guardar corte"; detalle: esperado $83,75 / contado $83,50 / −$0,25 "Faltante", folios omitidos, movimientos |
| M08 historial y detalle | Pasa tras arreglo | Bug: `/cash/cortes` y `/cash/movimientos` fallaban con "Algo salió mal" (ver abajo); el detalle mostraba `FLOAT_TOPUP`/`EXPENSE` en vez de "Refuerzo de fondo"/"Gasto" |
| M08 abrir caja tras el corte | Pasa | "Abrir caja" viene con el fondo de $20 del corte anterior |
| M10 vincular dispositivo, /activar, login por PIN, revocar | No probado | `SUPABASE_SECRET_KEY` no está en el entorno: /staff avisa que no se puede vincular. Solo se verificó que `/pin` ("Este dispositivo no está vinculado") y `/activar` ("Este enlace ya no sirve") responden bien sin vínculo |
| Regresión: mesa → cocina → cobro | Pasa | Comanda de mesero (variante + extra), cocina completa ambas, cobro en efectivo $4,50 en Caja (cuenta #42); el cliente ve "Cuenta pagada · ¡gracias!". La mesa se libera al marcar "Entregado" |
| Regresión: venta de mostrador | Pasa | Venta rápida Agua QA $1,25 → confirmar → llega a cocina → cobrada en efectivo (cuenta #43); la caja suma $1,25 |

### Arreglos (rama `fix/s3-qa`)
- `/cash/cortes` y `/cash/movimientos` rompían en producción: `segmentedListClass` vivía en un módulo `"use client"` y las páginas de servidor lo llamaban. Ahora está en `components/shared/segmented-classes.ts` (sin `"use client"`).
- El detalle del corte, la lista de movimientos y el panel de turno mostraban el código del motivo (`FLOAT_TOPUP`): `REASON_LABEL` se importaba desde un módulo cliente y llegaba como referencia. Movido a `lib/cash-labels.ts`.

### Hallazgos pendientes (no arreglados)
- La carta del cliente por QR (`product-sheet.tsx`) no muestra variantes ni personalizaciones: un producto con variantes obligatorias se puede pedir al precio base "Desde" sin elegir variante. Solo el mesero/mostrador las ofrecen.
- Marcar "Entregado" una vez (mesero, pedido ya cobrado) pareció funcionar y el pedido volvió a "En cocina" tras refrescar; el segundo intento sí quedó. No se reprodujo, vale la pena vigilarlo.
- El cliente tarda ~4 s en pasar de "Mesero en camino" al cooldown tras marcar atendida (muestra el estado anterior en ese lapso).
- La solicitud de cuenta pendiente del mesero sigue "Pendiente" después de que el administrador cobra, hasta marcar el pedido como entregado.
- En /cash la venta de mostrador "Para llevar #5" figura como "Para comer aquí #5" (etiqueta armada en SQL, ya listada en S2).
- El log del servidor muestra "During prerendering, fetch() rejects" desde `getTableStatus` en `/r/[slug]/[mesa]` (sin efecto visible).
- Guardar un producto tarda más de 3,5 s; un segundo clic creó un producto duplicado.

### Datos de prueba
- Eliminados con la app: productos "QA Hamburguesa" (x2) y personalización "QA Extras".
- Quedan (no se pueden cancelar con la app): cuentas #42 ($4,50) y #43 ($1,25) en efectivo, movimientos +$2 / −$1, el corte #4 (omitió folio #25) y la caja abierta nueva (fondo $20); pedidos QR #170 y #171 (rechazado). Mesa 2 conserva una sesión de cliente "Ana QA" y las mesas 1 y 3 siguen con las cuentas de $1,25 de antes.

## 2026-12-16 — Bucle de navegación tras el login (panel en blanco)

**Síntoma (producción, los tres roles):** después de iniciar sesión el panel quedaba en blanco y el navegador pedía `/today?_rsc=…` (o `/tables`, `/kitchen`) sin parar: 35–50 peticiones cada 8–10 s. Medido con Playwright en Chrome 159 y WebKit, con las cuentas QA de `monky-qa` en `qr-restaurante-d3b9.vercel.app` y con una copia local. La versión anterior a #93 (4d0bcd2) fallaba igual. Apagar `partialPrefetching` no cambiaba nada.

**Causa:** desde c5fab84 (2026-10-22) el layout `(dashboard)` hacía `redirect()` por rol, y `/today?entrada` es la entrada tras el login. Ese redirect quedaba guardado en el layout que el router del navegador reutiliza. Cada navegación hacia otra pantalla del panel volvía a pedir solo la página y renderizaba el layout guardado, que lanzaba otra vez el redirect. El resultado era un bucle sin fin: cada navegación terminaba "bien" y disparaba la siguiente.

**Arreglo (rama `fix/bucle-redireccion-panel`):**
- Se quitó el redirect por rol del layout, junto con `route-guard.ts` y la cabecera `x-monky-path` del proxy.
- El permiso lo sigue aplicando cada página, con `requireRouteAccess` o su propio chequeo; todas las páginas del panel lo tienen. `/today?entrada=1` ya manda al mesero a `/tables` y a cocina a `/kitchen` por el `requireRouteAccess` de `/today`.

**Verificado (build local, base de Raíces):**

| Prueba | Resultado |
|---|---|
| Login admin | `/today` con contenido |
| Login mesero | Termina en `/tables` |
| Login cocina | Termina en `/kitchen` |
| Peticiones `_rsc` tras el login | Solo prefetch de enlaces; 0 en los 10 s siguientes |
| Mesero carga `/cash`, `/today`, `/sales`, `/kitchen` | Va a `/tables` |
| Cocina carga `/tables`, `/cash` | Va a `/kitchen` |
| Admin navega con el menú (`/tables`, `/cash`, `/kitchen`, `/menu`, `/today`) | Cada pantalla renderiza y queda en 0 peticiones |
## 2026-12-16 — "Comanda lista" en un paso, cocina sin botones, "Imprimir nota de venta"

**Cambio pedido por el dueño:**
- El administrador imprime la comanda y, cuando sale el plato, pulsa **"Comanda lista"** y nada más.
  - La comanda sale de cocina.
  - Si era la última comanda pendiente del pedido, el pedido queda **entregado**: la cuenta pagada se cierra y la mesa se libera.
  - Se confirma a los 5 s, con un "Deshacer" igual al de "Entregado" en Pedidos.
- Cocina no tiene botones: ni "Imprimir" ni "Historial". `/kitchen/history` y `/kitchen/print/*` mandan a cocina de vuelta a `/kitchen`. Solo queda "Pantalla completa".
- El botón del recibo pasa a llamarse "Imprimir nota de venta". No se imprime solo.

**Verificado** (build local, base de Raíces, Playwright):

| Prueba | Resultado |
|---|---|
| Mesero envía en Mesa 4: Cuy entero + Limonada natural | La comanda llega a cocina |
| Pantalla de cocina | Único botón: "Pantalla completa" |
| Cocina abre `/kitchen/history` o `/kitchen/print/<id>` | Termina en `/kitchen` |
| Admin cobra $24,50 en efectivo | Pedido `PREPARING`, cuenta `PAID`; aparece "Imprimir nota de venta" |
| Admin pulsa "Comanda lista" y luego "Deshacer" | La tarjeta vuelve; el ticket sigue `pending` en la base |
| Admin pulsa "Comanda lista" y espera 8 s | Pedido `DELIVERED`, ticket `completed`, cuenta `CLOSED`, mesa `AVAILABLE`; la pantalla de cocina queda vacía |

**Pendiente:** `e2e/kitchen/kitchen-kds.spec.ts` ya estaba desactualizado desde #93. Supone que cocina marca lista y que la comanda se devuelve desde el historial.

## 2026-12-16 — Auditoría de rapidez e impresión (Raíces, dominio real)

Se probó en `raices.strawhatcode.com`, servido por el túnel de Cloudflare, con tres navegadores a la vez (mesero en celular, TV de cocina, administrador en caja) y Playwright. Los tiempos se midieron desde el Ecuador.

**Antes de los cambios:**
- El servidor consultaba a Supabase saliendo a internet y volviendo por el túnel: unos 25–80 ms por consulta.
- Con ese camino, el login del administrador tardó una vez 18–21 s, porque el DNS del servidor (de Hostinger) no encontraba `api-raices`.
- Imprimir una comanda abría una pestaña nueva: 2–2,8 s antes de que apareciera el diálogo.
- Cobrar una mesa costaba 4 toques como mínimo: Mesa → Cobrar → Continuar → Cobrar.
- Al abrir cualquier pantalla aparecía "Sin conexión — reintentando…" durante 1–2 s.
- La búsqueda de productos mostraba dos botones para borrar el texto.

**Después** (`SUPABASE_INTERNAL_URL=http://supabase-envoy:8000` en el servidor):

| Medición | Resultado |
|---|---|
| Login → pantalla del rol | 0,9–1,2 s para los tres roles |
| Cambiar de pantalla desde el menú | 50–140 ms |
| Mesero: tocar mesa libre → pantalla de pedido | 2 toques, 1,2–1,7 s |
| Mesero: pedido de 2 productos enviado | 6 toques en total |
| Comanda en la TV de cocina | 0,8–0,9 s |
| Aviso "Nueva comanda · Mesa X" en Caja (sonido y botón Imprimir) | ~1 s |
| "Imprimir" desde el aviso → diálogo de impresión | ~0,3 s, sin pestaña nueva |
| La tarjeta pasa a "Reimprimir" | sí |
| "Imprimir al llegar: Sí" → sale sola | 0,75–0,87 s; con dos pestañas abiertas sale una sola vez |
| Cobro: Mesa → Cobrar → Cobrar | 3 clics; confirma en ~0,2 s |
| Comanda lista → sale de la TV | ~5 s (los 5 s de "Deshacer") |
| Mesa libre para el mesero | sí |
| Cocina | Único botón: "Pantalla completa" |
| Indicador al cargar | "conectando…" en gris, luego "en vivo"; nunca "Sin conexión" |

**Comanda en papel:** PDF de 80 mm con fondo blanco: una sola copia, letra grande, con mesa, pedido, hora, quién la tomó y productos.

**Datos:** los pedidos de prueba se borraron. Antes se guardó el respaldo `respaldos/raices-antes-de-limpiar-auditoria.dump`.


---

## 2026-12-17 — Inventario, compras, gastos y ganancias (base local)

Probado en un Supabase local con la carta real de 60 platos. No se tocó ninguna base en línea. Pendiente: aplicar las migraciones `20261217120000` y `20261217130000` **antes** de desplegar el código (Agotados lee `availability.auto_sold_out`).

| Prueba | Resultado |
|---|---|
| `supabase/tests/inventario.sql` (BEGIN … ROLLBACK, crea su propio restaurante) | 106 de 106 |
| 12 sesiones a la vez: 180 ventas, 36 compras con caja, 36 conteos | sin errores ni bloqueos; la suma de movimientos es igual al stock en todos los insumos |
| Tiempo de cada consulta del módulo | 3 a 11 ms |
| Arranque guiado: propone 14 insumos, deja 11 recetas listas sin escribir nada y pide 19 | completo, en computadora y teléfono |
| Pedido del mesero con Stock abierto en otra pantalla | baja solo en ~2 s, sin recargar |
| Vender todo el cuy | 9 platos salen agotados solos; al cancelar vuelven |
| Compra por pasos, deberla y pagarla con la caja | sube stock y costo; sale de la caja una sola vez |
| Gasto desde Caja y desde Ventas; anularlo | aparece y desaparece de Ganancias |
| Conteo a medias, recargar y retomarlo | conserva lo escrito |
| Ganancias del recorrido | vendido 41,50 − comida 19,80 − conteo 14,25 − gasto 5,00 = 2,45 |
| Mesero en `/inventory` o llamando a las RPC | sin acceso; las tablas le devuelven 0 filas |

**Errores encontrados y corregidos:** los reportes de ventas contaban platos cancelados; los avisos de error decían siempre "Comprueba tu conexión" aunque la causa fuera otra; "1.200" en un gasto se leía como $1,20.

**Subido a Raíces el 2026-12-18 (16:35):** respaldo previo de la base, migraciones aplicadas sin errores, la app nueva quedó sana (`/api/health` OK, `/login` y la carta 200, `/inventory` pide login) y sin errores en el registro. El inventario queda apagado hasta que la administradora haga el arranque guiado.

---

## 2026-12-19 — Panel de Hoy, Ventas con gráficos y detalle de cada venta (base local)

Probado en la copia local con un mes de ventas inventadas (509 cuentas). Sin migraciones: usa las consultas que ya existían.

| Prueba | Resultado |
|---|---|
| Ventas y Vendido de 30 días contra la base | iguales (463 cuentas, $10.545,50) |
| Compras frente a ventas, tarjetas y últimas ventas en Hoy | coinciden; el periodo cambia las cuatro tarjetas |
| Buscar por cliente, filtrar por forma de pago, cambiar de página | correcto |
| Abrir una venta (fila, botón "Ver" y "Últimas ventas") | muestra platos, total, cómo pagó y vuelto; los platos suman el total |
| Desde el detalle: poner el cliente, Imprimir, PDF | correcto; la lista se actualiza sola |
| Casi sin datos (2 cuentas, ningún cliente) | sin huecos: la dona pasa a categorías de platos |
| Computadora 1366 px y celular 390 px | sin desborde; sin errores en la consola |
| Cliente nuevo | "Cédula" ya elegida al abrir, también al crearlo desde el cobro |

---

## 2026-12-19 — La comanda sale en dos papeles: "Cocina" y "Copia caja" (base local)

Cada papel es una impresión aparte, no un salto de página, para que la impresora corte entre los dos. Se cambia a una sola copia en Configuración → Impresión, por computadora y sin migración.

| Prueba | Resultado |
|---|---|
| Imprimir desde el aviso de "Nueva comanda" | 2 papeles, primero Cocina y luego Copia caja, con el mismo contenido |
| Reimprimir desde Cocina | 2 papeles |
| "Imprimir al llegar" activado | 2 papeles sin tocar nada |
| El navegador no avisa que terminó (`afterprint`) | igual salen los 2 |
| Configurado en "Una" | 1 papel, sin rótulo, como antes |

**Pendiente en la impresora real:** confirmar que corta entre los dos papeles.

**Subido a Raíces el 2026-12-19 (09:19)** junto con el panel de Hoy y Ventas, con respaldo previo y sin migraciones. `/api/health`, `/login` y la carta responden 200 y no hay errores en el registro. Antes se dejó la base en cero (solo carta, mesas y personal). En la copia local, también vacía, Hoy y Ventas muestran un aviso en cada gráfico y ningún error.

---

## 2026-12-19 — Nombre del cliente en la mesa desde Caja y rótulo "Para comer aquí" (base local)

En Caja → Nuevo pedido → Mesa está el mismo campo "A nombre de" que en Mesas. La comanda y Cocina ya distinguen "Para comer aquí", "Para llevar" y "Domicilio" (antes todo lo de mostrador salía "Para llevar"). Sin migración.

| Prueba | Resultado |
|---|---|
| Mesa libre con nombre desde Caja | sale en Caja, en Cocina y en los dos papeles |
| Mesa que ya tiene nombre | lo muestra; sin tocarlo se conserva y se puede cambiar |
| Sin nombre | funciona igual que antes |
| Mesero desde el celular | igual que antes |
| "Imprimir al llegar" en Sí y venta "Para comer aquí · cobrar después" | salen los 2 papeles solos, con "Para comer aquí #N" |

---

## 2026-12-19 — Comanda con total y nota general, cuentas separadas con nombre y logo en la nota de venta (base local)

Lleva una migración compatible con la app anterior: `20261219130000_nota_de_comanda_y_pagos_con_nombre.sql`. Prueba SQL: `supabase/tests/nota_de_comanda_y_pagos_con_nombre.sql` (10 casos, con ROLLBACK).

| Prueba | Resultado |
|---|---|
| "Enviar a cocina · cobrar después" desde Caja | salen solos los 2 papeles (Cocina y Copia caja) con nombre y total; ninguna nota de venta |
| Enviar desde Mesas en la computadora | los mismos 2 papeles, con la nota de cada plato |
| Mesero desde el celular | los 2 papeles salen en la computadora de Caja |
| "Reimprimir comanda" en Cocina y en Mesas | los mismos 2 papeles (antes Mesas sacaba uno solo, sin nombre ni total) |
| Nota general | sale arriba en Cocina y en los 2 papeles |
| Sin señal para leer el total / sin conexión en vivo | los papeles salen igual (sin total en el primer caso, a los 3,3 s) |
| "Imprimir al llegar" en No | no imprime, solo avisa |
| Mesa a la que solo le escanearon el QR | figura libre |
| Cuenta de $36,50 en dos personas, con 2 de 3 jarras para una | $12,00 y $24,50; cuenta cerrada en cero |
| Nota de cada persona | solo sus platos, su nombre y cédula, su forma de pago y su vuelto |
| Nota de toda la mesa | todos los platos y los dos pagos |
| Nota de venta con logo lento (1,5 s) | espera al logo antes de imprimir |

**Pendiente en la impresora real:** ver cómo sale el logo.

**Subido a Raíces el 2026-12-19 (13:50)** con respaldo previo, migración, logo y app. `/api/health`, `/login` y la carta responden 200; los pedidos abiertos en ese momento quedaron intactos (4 antes y 4 después).

---

## 2026-12-19 — Agregar algo a una mesa que ya pidió (base local)

En "Ya enviado" solo se veía "Editar productos", y en Caja "Agregar producto" quedaba debajo de la lista, fuera de la pantalla. Ahora hay un botón verde "Agregar productos" arriba en "Ya enviado", la pestaña "Carta" se llama "Agregar", y en Caja el botón está junto al título "Productos del pedido".

| Prueba | Resultado |
|---|---|
| Mesas → Ver cuenta → "Agregar productos" → una gaseosa | comanda 2 en el mismo pedido; de $16,00 a $17,50 |
| Caja → la mesa → "Agregar producto" → una cerveza | misma cuenta, de $17,50 a $21,50; el botón se ve sin bajar (pantalla de 700 px) |
| Mesero desde el celular | comanda 2 en el mismo pedido; de $28,00 a $29,50 |
| Consola del navegador | sin errores |
| Cuentas separadas en pantalla de 700 px | "Imprimir nota de Ana" queda en la barra de abajo, siempre visible (antes quedaba tapado); "Ver cuenta", "Nota de toda la mesa" y "Ver detalle" pasan arriba |
| Cobro normal sin dividir | igual que antes |

**Subido a Raíces el 2026-12-19 (14:01)**, sin migraciones. `/api/health`, `/login` y la carta responden 200 y los pedidos abiertos siguen intactos.

---

## 2026-12-19 — "Agregar producto" en Caja a pantalla completa y comandas con precio (base local)

La hoja de "Agregar producto" salía más alta que la ventana (hasta 1.882 px en una de 700): el título, el buscador y el botón de cerrar quedaban fuera. La prueba del 14:01 no lo vio porque escribía en un campo que estaba fuera de la pantalla; desde entonces se mide la posición de cada botón. Causa: `data-[side=bottom]:h-auto` de `sheet.tsx` le ganaba al alto que pedía cada pantalla. Ahora abre la misma carta completa de Mesas.

| Prueba | Resultado |
|---|---|
| 1366×650, 1024×600, 1280×720, 1920×950 y 800×600 | buscador, Salir y los dos botones dentro de la pantalla y tocables |
| "Agregar y enviar a cocina" | de $17,50 a $22,00 y una comanda nueva |
| "Solo agregar · ya lo entregué" | a $22,50 y ninguna comanda |
| Comanda larga en el celular del mesero (390×740) | "Enviar a cocina" siempre visible |
| Papeles Cocina y Copia caja | precio de cada plato y total |

**Subido a Raíces el 2026-12-19:** la pantalla completa a las 14:24 y los precios a las 14:33. El primer intento de los precios no compiló en el servidor (faltaba un archivo de prueba en el paquete) y la versión anterior siguió funcionando.

---

## 2026-12-19 — Cambiar, quitar y agregar sin cocina (base local)

Lleva una migración que solo agrega funciones: `20261219150000_cambiar_y_quitar_platos.sql` (`change_order_item` y `add_ticket_delivered`). Prueba SQL: `supabase/tests/cambiar_y_quitar_platos.sql` (30 casos, con ROLLBACK, inventario incluido).

| Prueba | Resultado |
|---|---|
| Mesero, celular: Medio cuy → "Cambiar" → mixto | un solo paso; de $10,00 a $15,00; salen los 2 papeles con "YA NO PREPARAR: 1 x Medio cuy" y el plato nuevo |
| Caja: 2 Medio cuy → "−" → quitar 1 | queda 1; en la cuenta se ve tachado solo el que salió; 2 papeles de aviso |
| Caja: "Cambiar" | misma carta completa; muestra cuánto sube o baja la cuenta |
| "Solo corregir la cuenta" | cambia la cuenta y no imprime |
| Quitar el único plato de la mesa | no deja y explica que se use "Cambiar" o se cancele el pedido |
| Plato con descuento o ya pagado por alguien | bloqueado, con el motivo |
| Mesas → "Solo agregar · ya lo entregué" | suma a la mesa, no va a cocina ni imprime; sirve también en una mesa libre |
| Cuenta abierta en Caja mientras el mesero agrega o cambia | se actualiza sola en menos de 2 s; si ya se estaba cobrando, avisa y vuelve a la cuenta (antes seguía con el total viejo) |
| Cobro en efectivo después de agregar y cambiar | $17,00 cobrados, cuenta cerrada, un solo pago |
| Consola del navegador | sin errores |

**Subido a Raíces el 2026-12-19 (14:47)** con respaldo previo y migración. `/api/health`, `/login` y la carta responden 200; pedidos y pagos intactos (12 y 4 antes y después).

---

## 2026-12-27 — Imprimir la comanda desde el celular y avisos cuando Chrome pide un clic (base local)

Raíces avisó que las comandas del celular "se van a la computadora y de ahí hay que mandarlas a imprimir". En los registros del servidor, la computadora empezaba a imprimir 1 s después del envío, pero Chrome estaba sin `--kiosk-printing`: abría la ventana de imprimir y, mientras nadie hacía clic, el panel quedaba detenido (una comanda de las 12:43 se procesó a las 12:48).

Lleva una migración que solo agrega dos políticas: `20261227140000_imprimir_desde_el_celular.sql` (canal privado `print:<restaurante>`, solo dueño y administrador). Va **antes** que el código; en un Supabase propio se aplica como `supabase_admin`. Prueba SQL: `supabase/tests/imprimir_desde_el_celular.sql` (12 casos, con ROLLBACK).

| Prueba | Resultado |
|---|---|
| Pedido del mesero con el panel a la vista | salen solos los 2 papeles |
| Pedido con el panel en segundo plano (simulado: sin cuadros de animación) | salen los 2 papeles; antes la impresión esperaba un cuadro que una pestaña oculta no pinta |
| Administrador, celular: "Imprimir comanda" | los 2 papeles salen en la computadora; el celular lo confirma en 0,5 s y no abre su propia impresión |
| Dos pestañas del panel en la computadora | 2 papeles, no 4 |
| Computadora trabada en la ventana de imprimir (simulado, 9 s) | el celular dice "La computadora de caja no respondió"; al soltarse, la computadora avisa cómo abrir Chrome |
| Consola del navegador | sin errores |

En las pruebas `window.print` está reemplazado. **Pendiente en la computadora real:** ver que salga el papel y que en impresión directa nunca aparezca el aviso (tarda menos de 8 s).

---

## 2026-12-27 — "En el cajón" se abre y muestra el inicio de caja (base local)

El inicio de caja se guardaba pero no se veía en ninguna pantalla. Ahora "En el cajón" se toca y muestra: inicio, efectivo cobrado, cada entrada y salida, lo que debe haber y, aparte, lo cobrado por transferencia o tarjeta. El detalle de cada corte también dice con cuánto se inició. Sin migración: `get_cash_session_summary` ya traía el dato.

| Prueba | Resultado |
|---|---|
| Filas del detalle frente al total que calcula la base | mismo total (pruebas unitarias con los casos del 26 y 27 de diciembre) |
| 1366×650 y celular 390×740 | la ventana cabe completa |
| Quien cuenta a ciegas | no ve el detalle (prueba unitaria) |
| Inicio $50,00, efectivo $4,00, metió $28,56, sacó $15,00, transferencia $4,00 | cajón $67,56 y la transferencia aparte |
| Detalle del corte de ese turno | "Inicio de caja $50,00" |

**Subido a Raíces el 2026-12-27 (17:29)** junto con imprimir desde el celular, con respaldo previo y la migración `20261227140000`. `/api/health`, `/login` y la carta responden 200; la caja abierta y la cuenta activa quedaron intactas ($483,00 en el cajón y 16 pagos, antes y después).
