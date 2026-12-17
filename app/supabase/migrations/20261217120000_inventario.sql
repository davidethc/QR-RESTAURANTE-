-- Inventario de restaurante: insumos, recetas, compras, conteos y proveedores.
--
-- Solo agrega (expand): hasta que el restaurante active el inventario, nada
-- descuenta y la app de hoy funciona igual.
--
--   · Un INSUMO se guarda en una sola medida (unidad, libra, kilo, litro…).
--   · Una RECETA es por precio/variante del plato: cuánto gasta de cada
--     insumo, o "no descuenta". Se puede escribir en otra medida compatible
--     (200 g de algo que se compra por libra): se convierte al guardar.
--   · stock_movements es el historial: cada cambio de stock deja una fila con
--     el saldo. `ingredients.stock_qty` es solo el último saldo.
--   · El stock baja cuando el pedido pasa a cocina y vuelve si se cancela.
--     Corre al confirmar la transacción y nunca bloquea la venta: si algo
--     falla, queda en audit_logs y el pedido sigue.
--   · Costo promedio ponderado: se recalcula en cada compra.
--   · Agotado automático: cuando lo que queda no alcanza para una porción.
--
-- Candados: todo cambio de stock toma PRIMERO el candado de inventario del
-- restaurante (inventory_lock) y es lo ÚLTIMO que se bloquea: la caja y los
-- pedidos se bloquean antes. Así dos pedidos a la vez no se traban.

-- 1. Medidas ------------------------------------------------------------------

create or replace function public.inventory_unit_factor(p_unit text)
returns numeric
language sql
immutable
set search_path to ''
as $$
  select case p_unit
    when 'unit' then 1
    when 'g' then 1 when 'oz' then 28.349523125 when 'lb' then 453.59237 when 'kg' then 1000
    when 'ml' then 1 when 'l' then 1000
  end::numeric;
$$;

create or replace function public.inventory_unit_kind(p_unit text)
returns text
language sql
immutable
set search_path to ''
as $$
  select case
    when p_unit = 'unit' then 'count'
    when p_unit in ('g', 'oz', 'lb', 'kg') then 'mass'
    when p_unit in ('ml', 'l') then 'volume'
  end;
$$;

create or replace function public.inventory_convert(p_quantity numeric, p_from text, p_to text)
returns numeric
language plpgsql
immutable
set search_path to ''
as $$
begin
  if p_from = p_to then
    return p_quantity;
  end if;
  if public.inventory_unit_kind(p_from) is null
     or public.inventory_unit_kind(p_from) is distinct from public.inventory_unit_kind(p_to) then
    raise exception 'La medida de la receta no es compatible con la del insumo';
  end if;
  return round(p_quantity * public.inventory_unit_factor(p_from) / public.inventory_unit_factor(p_to), 6);
end;
$$;

-- 2. Tablas -------------------------------------------------------------------

create table if not exists public.inventory_settings (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  enabled       boolean not null default false,
  enabled_at    timestamptz,
  auto_sold_out boolean not null default true,
  updated_at    timestamptz not null default now()
);

create table if not exists public.ingredients (
  id             uuid primary key default gen_random_uuid(),
  restaurant_id  uuid not null references public.restaurants(id) on delete cascade,
  name           text not null check (length(btrim(name)) between 2 and 60),
  unit           text not null check (unit in ('unit', 'lb', 'kg', 'g', 'oz', 'l', 'ml')),
  category       text not null default 'otros'
                 check (category in ('carnes', 'mariscos', 'bebidas', 'verduras', 'postres', 'abarrotes', 'otros')),
  stock_qty      numeric(14,4) not null default 0,
  avg_cost       numeric(14,6) not null default 0 check (avg_cost >= 0),
  min_stock      numeric(14,4) not null default 0 check (min_stock >= 0),
  -- Cómo llega del proveedor ("jaba" de 12): solo ayuda a escribir la compra.
  pack_name      text check (pack_name is null or length(pack_name) between 2 and 20),
  pack_size      numeric(14,4) check (pack_size is null or pack_size > 0),
  -- null = todavía no se dijo cuánto había al empezar.
  initialized_at timestamptz,
  active         boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint ingredients_pack_complete check ((pack_name is null) = (pack_size is null)),
  constraint ingredients_id_restaurant_key unique (id, restaurant_id)
);
create unique index if not exists ingredients_restaurant_name_uq
  on public.ingredients (restaurant_id, lower(name)) where active;

create table if not exists public.recipes (
  variant_id    uuid primary key references public.product_variants(id) on delete cascade,
  product_id    uuid not null references public.products(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  -- false = "no descuenta": decidido a propósito, no es que falte la receta.
  tracks        boolean not null,
  updated_by    uuid,
  updated_at    timestamptz not null default now()
);
create index if not exists recipes_restaurant_idx on public.recipes (restaurant_id);
create index if not exists recipes_product_idx on public.recipes (product_id);

create table if not exists public.recipe_items (
  variant_id     uuid not null references public.recipes(variant_id) on delete cascade,
  ingredient_id  uuid not null,
  restaurant_id  uuid not null,
  -- Como la escribió la persona…
  quantity       numeric(14,4) not null check (quantity > 0),
  unit           text not null check (unit in ('unit', 'lb', 'kg', 'g', 'oz', 'l', 'ml')),
  -- …y en la medida del insumo, que es lo que se descuenta.
  stock_quantity numeric(14,6) not null check (stock_quantity > 0),
  position       integer not null default 0,
  primary key (variant_id, ingredient_id),
  constraint recipe_items_ingredient_fkey
    foreign key (ingredient_id, restaurant_id) references public.ingredients(id, restaurant_id) on delete restrict
);
create index if not exists recipe_items_ingredient_idx on public.recipe_items (ingredient_id, restaurant_id);

create table if not exists public.suppliers (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name          text not null check (length(btrim(name)) between 2 and 80),
  tax_id        text check (tax_id is null or length(tax_id) between 3 and 20),
  phone         text check (phone is null or length(phone) <= 30),
  notes         text check (notes is null or length(notes) <= 200),
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint suppliers_id_restaurant_key unique (id, restaurant_id)
);
create unique index if not exists suppliers_restaurant_name_uq
  on public.suppliers (restaurant_id, lower(name)) where active;

create table if not exists public.purchases (
  id              uuid primary key default gen_random_uuid(),
  restaurant_id   uuid not null references public.restaurants(id) on delete restrict,
  number          integer not null check (number >= 1),
  -- null = mercado o compra sin proveedor fijo.
  supplier_id     uuid,
  status          text not null default 'POSTED' check (status in ('POSTED', 'VOID')),
  total           numeric(10,2) not null check (total >= 0),
  invoice_number  text check (invoice_number is null or length(invoice_number) <= 40),
  purchased_on    date not null,
  -- cash = sale de la caja · transfer = transferencia u otro dinero · credit = se debe.
  payment_method  text not null check (payment_method in ('cash', 'transfer', 'credit')),
  paid_with       text check (paid_with in ('cash', 'transfer')),
  paid_at         timestamptz,
  note            text check (note is null or length(note) <= 300),
  idempotency_key uuid not null,
  created_by      uuid,
  created_at      timestamptz not null default now(),
  voided_by       uuid,
  voided_at       timestamptz,
  void_reason     text,
  constraint purchases_supplier_fkey
    foreign key (supplier_id, restaurant_id) references public.suppliers(id, restaurant_id) on delete restrict,
  constraint purchases_paid_complete check ((paid_at is null) = (paid_with is null)),
  constraint purchases_restaurant_number_uq unique (restaurant_id, number),
  constraint purchases_idempotency_uq unique (restaurant_id, idempotency_key)
);
create index if not exists purchases_restaurant_date_idx on public.purchases (restaurant_id, purchased_on desc, number desc);
create index if not exists purchases_supplier_idx on public.purchases (supplier_id, restaurant_id) where supplier_id is not null;
create index if not exists purchases_unpaid_idx on public.purchases (restaurant_id) where paid_at is null and status = 'POSTED';

create table if not exists public.purchase_items (
  purchase_id   uuid not null references public.purchases(id) on delete cascade,
  ingredient_id uuid not null,
  restaurant_id uuid not null,
  quantity      numeric(14,4) not null check (quantity > 0),
  total_cost    numeric(10,2) not null check (total_cost >= 0),
  unit_cost     numeric(14,6) not null check (unit_cost >= 0),
  position      integer not null default 0,
  primary key (purchase_id, ingredient_id),
  constraint purchase_items_ingredient_fkey
    foreign key (ingredient_id, restaurant_id) references public.ingredients(id, restaurant_id) on delete restrict
);
create index if not exists purchase_items_ingredient_idx on public.purchase_items (ingredient_id, restaurant_id);

create table if not exists public.inventory_counts (
  id              uuid primary key default gen_random_uuid(),
  restaurant_id   uuid not null references public.restaurants(id) on delete restrict,
  number          integer not null check (number >= 1),
  items_count     integer not null check (items_count >= 1),
  -- Valor de la diferencia al costo promedio: negativo = faltó.
  diff_value      numeric(12,2) not null default 0,
  note            text check (note is null or length(note) <= 300),
  idempotency_key uuid not null,
  created_by      uuid,
  created_at      timestamptz not null default now(),
  constraint inventory_counts_number_uq unique (restaurant_id, number),
  constraint inventory_counts_idempotency_uq unique (restaurant_id, idempotency_key)
);

create table if not exists public.inventory_count_items (
  count_id      uuid not null references public.inventory_counts(id) on delete cascade,
  ingredient_id uuid not null,
  restaurant_id uuid not null,
  expected_qty  numeric(14,4) not null,
  counted_qty   numeric(14,4) not null check (counted_qty >= 0),
  unit_cost     numeric(14,6) not null,
  primary key (count_id, ingredient_id),
  constraint inventory_count_items_ingredient_fkey
    foreign key (ingredient_id, restaurant_id) references public.ingredients(id, restaurant_id) on delete restrict
);
create index if not exists inventory_count_items_ingredient_idx
  on public.inventory_count_items (ingredient_id, restaurant_id);

create table if not exists public.stock_movements (
  id            bigint generated always as identity primary key,
  restaurant_id uuid not null,
  ingredient_id uuid not null,
  type          text not null check (type in ('INITIAL', 'PURCHASE', 'PURCHASE_VOID', 'SALE', 'SALE_REVERSAL', 'COUNT')),
  quantity      numeric(14,4) not null check (quantity <> 0),
  unit_cost     numeric(14,6) not null default 0,
  stock_after   numeric(14,4) not null,
  order_item_id uuid references public.order_items(id) on delete set null,
  variant_id    uuid,
  purchase_id   uuid references public.purchases(id) on delete set null,
  count_id      uuid references public.inventory_counts(id) on delete set null,
  created_by    uuid,
  created_at    timestamptz not null default now(),
  constraint stock_movements_ingredient_fkey
    foreign key (ingredient_id, restaurant_id) references public.ingredients(id, restaurant_id) on delete restrict
);
create index if not exists stock_movements_ingredient_idx on public.stock_movements (ingredient_id, id desc);
create index if not exists stock_movements_order_item_idx on public.stock_movements (order_item_id) where order_item_id is not null;
create index if not exists stock_movements_purchase_idx on public.stock_movements (purchase_id) where purchase_id is not null;
create index if not exists stock_movements_count_idx on public.stock_movements (count_id) where count_id is not null;
create index if not exists stock_movements_restaurant_type_idx on public.stock_movements (restaurant_id, type, created_at);

-- Agotado puesto por el inventario (se quita solo al llegar mercadería). Si
-- una persona cambia el interruptor, deja de ser automático.
alter table public.availability add column if not exists auto_sold_out boolean not null default false;

create or replace function public.trg_availability_manual_override()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if new.available is distinct from old.available and new.auto_sold_out = old.auto_sold_out then
    new.auto_sold_out := false;
  end if;
  return new;
end;
$$;
drop trigger if exists availability_manual_override on public.availability;
create trigger availability_manual_override
  before update of available on public.availability
  for each row execute function public.trg_availability_manual_override();

drop trigger if exists ingredients_set_updated_at on public.ingredients;
create trigger ingredients_set_updated_at before update on public.ingredients
  for each row execute function public.set_updated_at();
drop trigger if exists suppliers_set_updated_at on public.suppliers;
create trigger suppliers_set_updated_at before update on public.suppliers
  for each row execute function public.set_updated_at();

-- 3. RLS: leer, solo OWNER y ADMIN. Escribir, solo por las RPC ----------------

do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'inventory_settings', 'ingredients', 'recipes', 'recipe_items', 'suppliers', 'purchases',
    'purchase_items', 'inventory_counts', 'inventory_count_items', 'stock_movements'
  ] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('drop policy if exists %I on public.%I', v_table || '_select_managers', v_table);
    execute format(
      'create policy %I on public.%I for select to authenticated using ('
      || 'public.user_has_restaurant_role(restaurant_id, ''OWNER'') or public.user_has_restaurant_role(restaurant_id, ''ADMIN''))',
      v_table || '_select_managers', v_table);
    execute format('revoke all on table public.%I from anon, authenticated', v_table);
    execute format('grant select on table public.%I to authenticated', v_table);
    execute format('grant all on table public.%I to service_role', v_table);
  end loop;
end;
$$;

-- 4. Internas -----------------------------------------------------------------

create or replace function public.inventory_guard(p_restaurant_id uuid)
returns void
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;
  if p_restaurant_id is null or not (
    public.user_has_restaurant_role(p_restaurant_id, 'OWNER')
    or public.user_has_restaurant_role(p_restaurant_id, 'ADMIN')
  ) then
    raise exception 'No autorizado para gestionar el inventario';
  end if;
end;
$$;

create or replace function public.inventory_lock(p_restaurant_id uuid)
returns void
language sql
set search_path to ''
as $$
  select pg_advisory_xact_lock(hashtextextended('inventory:' || p_restaurant_id::text, 0));
$$;

-- Marca agotado lo que dejó de alcanzar para una porción y lo vuelve a poner
-- cuando alcanza. Solo actúa cuando el cambio de stock CRUZA esa línea: si la
-- persona reactiva un plato a mano, la siguiente venta no se lo vuelve a quitar.
create or replace function public.inventory_refresh_sold_out(p_restaurant_id uuid, p_before jsonb)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not exists (select 1 from public.inventory_settings s
                 where s.restaurant_id = p_restaurant_id and s.enabled and s.auto_sold_out) then
    return;
  end if;

  with touched as (
    select distinct ri.variant_id
    from public.recipe_items ri
    where ri.restaurant_id = p_restaurant_id
      and ri.ingredient_id in (select k::uuid from jsonb_object_keys(p_before) k)
  ), possible as (
    select ri.variant_id,
           bool_and(coalesce((p_before ->> i.id::text)::numeric, i.stock_qty) >= round(ri.stock_quantity, 4)) as before_ok,
           bool_and(i.stock_qty >= round(ri.stock_quantity, 4)) as after_ok
    from touched t
    join public.recipe_items ri on ri.variant_id = t.variant_id
    join public.recipes r on r.variant_id = ri.variant_id and r.tracks
    join public.ingredients i on i.id = ri.ingredient_id
    group by ri.variant_id
  )
  insert into public.availability as a (restaurant_id, item_type, item_id, available, auto_sold_out)
  select p_restaurant_id, 'variant', p.variant_id, p.after_ok, not p.after_ok
  from possible p
  left join public.availability cur
    on cur.restaurant_id = p_restaurant_id and cur.item_type = 'variant' and cur.item_id = p.variant_id
  where (p.before_ok and not p.after_ok and coalesce(cur.available, true))
     or (not p.before_ok and p.after_ok and cur.auto_sold_out and not cur.available)
  order by p.variant_id
  on conflict (restaurant_id, item_type, item_id)
  do update set available = excluded.available, auto_sold_out = excluded.auto_sold_out;
end;
$$;

-- Único lugar que cambia el stock. p_moves: [{ingredient_id, type, quantity,
-- unit_cost?, order_item_id?, variant_id?, purchase_id?, count_id?}].
create or replace function public.inventory_apply(p_restaurant_id uuid, p_moves jsonb)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_move    jsonb;
  v_ing     public.ingredients%rowtype;
  v_qty     numeric(14,4);
  v_cost    numeric(14,6);
  v_new     numeric(14,4);
  v_avg     numeric(14,6);
  v_value   numeric;
  v_before  jsonb := '{}'::jsonb;
begin
  for v_move in select value from jsonb_array_elements(p_moves) loop
    v_qty := round((v_move ->> 'quantity')::numeric, 4);
    continue when v_qty = 0;

    select * into v_ing from public.ingredients
    where id = (v_move ->> 'ingredient_id')::uuid and restaurant_id = p_restaurant_id
    for update;
    if not found then
      raise exception 'Insumo no encontrado';
    end if;

    if not v_before ? v_ing.id::text then
      v_before := v_before || jsonb_build_object(v_ing.id::text, v_ing.stock_qty);
    end if;

    v_new  := v_ing.stock_qty + v_qty;
    v_cost := coalesce((v_move ->> 'unit_cost')::numeric, v_ing.avg_cost);
    v_avg  := v_ing.avg_cost;

    case v_move ->> 'type'
      when 'INITIAL' then
        v_avg := v_cost;
      when 'PURCHASE' then
        -- Con stock en cero o negativo no hay nada que promediar.
        v_avg := case when v_ing.stock_qty <= 0 or v_ing.avg_cost = 0 then v_cost
                      else (v_ing.stock_qty * v_ing.avg_cost + v_qty * v_cost) / v_new end;
      when 'PURCHASE_VOID' then
        v_value := v_ing.stock_qty * v_ing.avg_cost + v_qty * v_cost;
        if v_new > 0 and v_value > 0 then
          v_avg := v_value / v_new;
        end if;
      else
        null;
    end case;

    update public.ingredients set stock_qty = v_new, avg_cost = round(v_avg, 6) where id = v_ing.id;

    insert into public.stock_movements (
      restaurant_id, ingredient_id, type, quantity, unit_cost, stock_after,
      order_item_id, variant_id, purchase_id, count_id, created_by
    ) values (
      p_restaurant_id, v_ing.id, v_move ->> 'type', v_qty, v_cost, v_new,
      (v_move ->> 'order_item_id')::uuid, (v_move ->> 'variant_id')::uuid,
      (v_move ->> 'purchase_id')::uuid, (v_move ->> 'count_id')::uuid, auth.uid()
    );
  end loop;

  if v_before <> '{}'::jsonb then
    perform public.inventory_refresh_sold_out(p_restaurant_id, v_before);
  end if;
end;
$$;

-- Deja el stock como corresponde al estado ACTUAL del pedido: lo que está en
-- cocina o entregado descuenta una sola vez; lo cancelado vuelve. Llamarla de
-- más no hace nada.
create or replace function public.inventory_sync_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_restaurant_id uuid;
  v_enabled_at    timestamptz;
  v_moves         jsonb;
begin
  select o.restaurant_id, s.enabled_at into v_restaurant_id, v_enabled_at
  from public.orders o
  join public.inventory_settings s on s.restaurant_id = o.restaurant_id and s.enabled
  where o.id = p_order_id;
  if not found then
    return;
  end if;

  perform public.inventory_lock(v_restaurant_id);

  -- Vuelve lo que ya no va: línea o pedido cancelado, o cambio de variante.
  select jsonb_agg(jsonb_build_object(
           'ingredient_id', x.ingredient_id, 'type', 'SALE_REVERSAL', 'quantity', -x.net,
           'unit_cost', x.unit_cost, 'order_item_id', x.order_item_id, 'variant_id', x.variant_id
         ) order by x.order_item_id, x.ingredient_id)
  into v_moves
  from (
    select m.order_item_id, m.ingredient_id, m.variant_id, sum(m.quantity) as net, max(m.unit_cost) as unit_cost
    from public.stock_movements m
    join public.order_items oi on oi.id = m.order_item_id
    join public.orders o on o.id = oi.order_id
    where oi.order_id = p_order_id
      and m.type in ('SALE', 'SALE_REVERSAL')
      and (oi.cancelled or o.cancelled
           or o.status not in ('ACCEPTED', 'PREPARING', 'READY', 'DELIVERED')
           or m.variant_id is distinct from oi.variant_id)
    group by m.order_item_id, m.ingredient_id, m.variant_id
    having sum(m.quantity) <> 0
  ) x;
  if v_moves is not null then
    perform public.inventory_apply(v_restaurant_id, v_moves);
  end if;

  -- Baja lo que todavía no se descontó.
  select jsonb_agg(jsonb_build_object(
           'ingredient_id', ri.ingredient_id, 'type', 'SALE', 'quantity', -(ri.stock_quantity * oi.quantity),
           'order_item_id', oi.id, 'variant_id', oi.variant_id
         ) order by oi.created_at, oi.id, ri.position)
  into v_moves
  from public.orders o
  join public.order_items oi on oi.order_id = o.id
  join public.recipes r on r.variant_id = oi.variant_id and r.tracks
  join public.recipe_items ri on ri.variant_id = r.variant_id
  where o.id = p_order_id
    and not o.cancelled
    and o.status in ('ACCEPTED', 'PREPARING', 'READY', 'DELIVERED')
    and not oi.cancelled
    -- Lo vendido antes de activar el inventario no descuenta.
    and oi.created_at >= v_enabled_at
    and not exists (
      select 1 from public.stock_movements m
      where m.order_item_id = oi.id and m.variant_id = oi.variant_id and m.type in ('SALE', 'SALE_REVERSAL')
      group by m.ingredient_id having sum(m.quantity) <> 0
    );
  if v_moves is null then
    return;
  end if;

  -- Costo del plato en el momento de venderlo. Queda en null si a algún
  -- insumo le falta el costo: así la ganancia no sale inflada.
  update public.order_items oi
  set unit_cost = c.cost
  from (
    select x.order_item_id,
           case when bool_or(i.avg_cost = 0) then null
                else round(sum(ri.stock_quantity * i.avg_cost), 4) end as cost
    from (select distinct (value ->> 'order_item_id')::uuid as order_item_id,
                          (value ->> 'variant_id')::uuid as variant_id
          from jsonb_array_elements(v_moves)) x
    join public.recipe_items ri on ri.variant_id = x.variant_id
    join public.ingredients i on i.id = ri.ingredient_id
    group by x.order_item_id
  ) c
  where oi.id = c.order_item_id;

  perform public.inventory_apply(v_restaurant_id, v_moves);
end;
$$;

create or replace function public.trg_inventory_sync_order()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_order_id      uuid;
  v_restaurant_id uuid;
begin
  if tg_table_name = 'orders' then
    v_order_id := new.id;
  else
    v_order_id := new.order_id;
  end if;

  begin
    perform public.inventory_sync_order(v_order_id);
  exception when others then
    -- La venta nunca se cae por el inventario: queda anotado para revisarlo.
    select o.restaurant_id into v_restaurant_id from public.orders o where o.id = v_order_id;
    insert into public.audit_logs (restaurant_id, user_id, action, entity_type, entity_id, metadata)
    values (v_restaurant_id, auth.uid(), 'UPDATE', 'INVENTORY', v_order_id,
            jsonb_build_object('action', 'STOCK_SYNC_FAILED', 'error', sqlerrm, 'code', sqlstate));
  end;
  return null;
end;
$$;

-- Al confirmar (deferred): el pedido completo se descuenta de una vez y el
-- candado de inventario dura lo mínimo.
drop trigger if exists orders_inventory_sync on public.orders;
create constraint trigger orders_inventory_sync
  after update on public.orders
  deferrable initially deferred
  for each row
  when (old.status is distinct from new.status or old.cancelled is distinct from new.cancelled)
  execute function public.trg_inventory_sync_order();

drop trigger if exists order_items_inventory_sync_insert on public.order_items;
create constraint trigger order_items_inventory_sync_insert
  after insert on public.order_items
  deferrable initially deferred
  for each row execute function public.trg_inventory_sync_order();

drop trigger if exists order_items_inventory_sync_update on public.order_items;
create constraint trigger order_items_inventory_sync_update
  after update on public.order_items
  deferrable initially deferred
  for each row
  when (old.cancelled is distinct from new.cancelled or old.variant_id is distinct from new.variant_id)
  execute function public.trg_inventory_sync_order();

-- 5. Insumos ------------------------------------------------------------------

-- Todo lo que muestra la pestaña Stock (y los pasos de arranque).
create or replace function public.get_inventory(p_restaurant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_settings public.inventory_settings%rowtype;
  v_days     numeric;
begin
  perform public.inventory_guard(p_restaurant_id);
  select * into v_settings from public.inventory_settings where restaurant_id = p_restaurant_id;
  -- Consumo diario: últimas 2 semanas, o lo que lleve activo.
  v_days := least(14, greatest(1, extract(epoch from now() - coalesce(v_settings.enabled_at, now())) / 86400));

  return jsonb_build_object(
    'enabled', coalesce(v_settings.enabled, false),
    'enabled_at', v_settings.enabled_at,
    'auto_sold_out', coalesce(v_settings.auto_sold_out, true),
    'pending_recipes', (
      select count(*) from public.product_variants v
      join public.products p on p.id = v.product_id and p.active
      where p.restaurant_id = p_restaurant_id
        and not exists (select 1 from public.recipes r where r.variant_id = v.id)
    ),
    'ingredients', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'name', i.name, 'unit', i.unit, 'category', i.category,
        'stock_qty', i.stock_qty, 'avg_cost', i.avg_cost, 'min_stock', i.min_stock,
        'pack_name', i.pack_name, 'pack_size', i.pack_size,
        'initialized', i.initialized_at is not null,
        'dishes', (select count(*) from public.recipe_items ri
                   join public.recipes r on r.variant_id = ri.variant_id and r.tracks
                   join public.products p on p.id = r.product_id and p.active
                   where ri.ingredient_id = i.id),
        'daily_use', round(coalesce(u.used, 0) / v_days, 4)
      ) order by lower(i.name))
      from public.ingredients i
      left join (
        select m.ingredient_id, -sum(m.quantity) as used from public.stock_movements m
        where m.restaurant_id = p_restaurant_id and m.type in ('SALE', 'SALE_REVERSAL')
          and m.created_at >= now() - interval '14 days'
        group by m.ingredient_id
      ) u on u.ingredient_id = i.id
      where i.restaurant_id = p_restaurant_id and i.active
    ), '[]'::jsonb)
  );
end;
$$;

-- Alta rápida de varios (paso 1 del arranque). Si el insumo es un producto que
-- se vende tal cual (una cerveza), `variant_id` crea su receta 1 a 1.
create or replace function public.add_ingredients(p_restaurant_id uuid, p_items jsonb)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_item    jsonb;
  v_id      uuid;
  v_name    text;
  v_variant record;
  v_count   integer := 0;
begin
  perform public.inventory_guard(p_restaurant_id);
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'Elige al menos un insumo';
  end if;
  perform public.inventory_lock(p_restaurant_id);

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_name := btrim(regexp_replace(coalesce(v_item ->> 'name', ''), '\s+', ' ', 'g'));
    if length(v_name) not between 2 and 60 then
      raise exception 'El nombre del insumo debe tener entre 2 y 60 letras';
    end if;
    if public.inventory_unit_kind(v_item ->> 'unit') is null then
      raise exception 'Elige la medida de «%»', v_name;
    end if;

    select id into v_id from public.ingredients
    where restaurant_id = p_restaurant_id and active and lower(name) = lower(v_name);
    if not found then
      insert into public.ingredients (restaurant_id, name, unit, category)
      values (p_restaurant_id, v_name, v_item ->> 'unit', coalesce(v_item ->> 'category', 'otros'))
      returning id into v_id;
      v_count := v_count + 1;
    end if;

    if nullif(v_item ->> 'variant_id', '') is not null then
      select v.id, v.product_id into v_variant
      from public.product_variants v join public.products p on p.id = v.product_id
      where v.id = (v_item ->> 'variant_id')::uuid and p.restaurant_id = p_restaurant_id;
      if not found then
        raise exception 'El plato no existe en esta carta';
      end if;
      insert into public.recipes (variant_id, product_id, restaurant_id, tracks, updated_by)
      values (v_variant.id, v_variant.product_id, p_restaurant_id, true, auth.uid())
      on conflict (variant_id) do nothing;
      if found then
        insert into public.recipe_items (variant_id, ingredient_id, restaurant_id, quantity, unit, stock_quantity)
        select v_variant.id, i.id, p_restaurant_id, 1, i.unit, 1 from public.ingredients i where i.id = v_id;
      end if;
    end if;
  end loop;

  insert into public.audit_logs (restaurant_id, user_id, action, entity_type, entity_id, metadata)
  values (p_restaurant_id, auth.uid(), 'CREATE', 'INGREDIENT', null,
          jsonb_build_object('action', 'ADD_INGREDIENTS', 'count', v_count));
  return v_count;
end;
$$;

-- Alta o edición de uno. Con p_initial_quantity (solo al crear) deja el stock
-- y el costo de partida en el mismo paso.
create or replace function public.save_ingredient(
  p_restaurant_id    uuid,
  p_ingredient_id    uuid,
  p_name             text,
  p_unit             text,
  p_category         text,
  p_min_stock        numeric default 0,
  p_pack_name        text default null,
  p_pack_size        numeric default null,
  p_initial_quantity numeric default null,
  p_unit_cost        numeric default null
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_pack text := nullif(lower(btrim(coalesce(p_pack_name, ''))), '');
  v_row  public.ingredients%rowtype;
begin
  perform public.inventory_guard(p_restaurant_id);
  if length(v_name) not between 2 and 60 then
    raise exception 'El nombre del insumo debe tener entre 2 y 60 letras';
  end if;
  if public.inventory_unit_kind(p_unit) is null then
    raise exception 'Elige en qué se mide el insumo';
  end if;
  if coalesce(p_min_stock, 0) < 0 or coalesce(p_initial_quantity, 0) < 0 or coalesce(p_unit_cost, 0) < 0 then
    raise exception 'Las cantidades y los costos no pueden ser negativos';
  end if;
  if (v_pack is null) <> (p_pack_size is null) or coalesce(p_pack_size, 1) <= 0 then
    raise exception 'Escribe cómo llega el paquete y cuántos trae';
  end if;

  perform public.inventory_lock(p_restaurant_id);
  if exists (select 1 from public.ingredients
             where restaurant_id = p_restaurant_id and active and lower(name) = lower(v_name)
               and id is distinct from p_ingredient_id) then
    raise exception 'Ya tienes un insumo llamado «%»', v_name;
  end if;

  if p_ingredient_id is null then
    insert into public.ingredients (restaurant_id, name, unit, category, min_stock, pack_name, pack_size)
    values (p_restaurant_id, v_name, p_unit, coalesce(p_category, 'otros'), coalesce(p_min_stock, 0), v_pack, p_pack_size)
    returning * into v_row;
    if p_initial_quantity is not null then
      perform public.set_initial_stock(p_restaurant_id, jsonb_build_array(jsonb_build_object(
        'ingredient_id', v_row.id, 'quantity', p_initial_quantity, 'unit_cost', coalesce(p_unit_cost, 0))));
    end if;
  else
    select * into v_row from public.ingredients
    where id = p_ingredient_id and restaurant_id = p_restaurant_id and active for update;
    if not found then
      raise exception 'Insumo no encontrado';
    end if;
    if v_row.unit <> p_unit then
      if exists (select 1 from public.stock_movements where ingredient_id = v_row.id and type <> 'INITIAL') then
        raise exception 'Este insumo ya tiene compras o ventas: la medida no se puede cambiar. Crea uno nuevo';
      end if;
      if exists (select 1 from public.recipe_items where ingredient_id = v_row.id
                   and public.inventory_unit_kind(unit) <> public.inventory_unit_kind(p_unit)) then
        raise exception 'Hay recetas que usan este insumo en otra medida: corrígelas primero';
      end if;
      update public.recipe_items
      set stock_quantity = public.inventory_convert(quantity, unit, p_unit)
      where ingredient_id = v_row.id;
    end if;
    update public.ingredients
    set name = v_name, unit = p_unit, category = coalesce(p_category, category),
        min_stock = coalesce(p_min_stock, 0), pack_name = v_pack, pack_size = p_pack_size
    where id = v_row.id;
  end if;

  insert into public.audit_logs (restaurant_id, user_id, action, entity_type, entity_id, metadata)
  values (p_restaurant_id, auth.uid(),
          case when p_ingredient_id is null then 'CREATE' else 'UPDATE' end::public.audit_action,
          'INGREDIENT', v_row.id, jsonb_build_object('name', v_name, 'unit', p_unit, 'min_stock', p_min_stock));
  return v_row.id;
end;
$$;

-- Cuánto hay hoy y cuánto cuesta (paso 2). Se puede corregir mientras el
-- insumo no tenga compras, ventas ni conteos; después se usa el conteo.
create or replace function public.set_initial_stock(p_restaurant_id uuid, p_items jsonb)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_item jsonb;
  v_row  public.ingredients%rowtype;
  v_qty  numeric(14,4);
  v_cost numeric(14,6);
begin
  perform public.inventory_guard(p_restaurant_id);
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 300 then
    raise exception 'Escribe cuánto hay de al menos un insumo';
  end if;
  perform public.inventory_lock(p_restaurant_id);

  for v_item in select value from jsonb_array_elements(p_items) loop
    select * into v_row from public.ingredients
    where id = (v_item ->> 'ingredient_id')::uuid and restaurant_id = p_restaurant_id and active for update;
    if not found then
      raise exception 'Insumo no encontrado';
    end if;
    v_qty  := round((v_item ->> 'quantity')::numeric, 4);
    v_cost := round(coalesce((v_item ->> 'unit_cost')::numeric, 0), 6);
    if v_qty is null or v_qty < 0 or v_cost < 0 then
      raise exception 'Revisa la cantidad y el costo de «%»', v_row.name;
    end if;
    if exists (select 1 from public.stock_movements where ingredient_id = v_row.id and type <> 'INITIAL') then
      raise exception '«%» ya tiene movimientos: corrígelo con un conteo', v_row.name;
    end if;

    delete from public.stock_movements where ingredient_id = v_row.id and type = 'INITIAL';
    update public.ingredients
    set stock_qty = 0, avg_cost = v_cost, initialized_at = now(),
        min_stock = coalesce((v_item ->> 'min_stock')::numeric, min_stock)
    where id = v_row.id;
    if v_qty > 0 then
      perform public.inventory_apply(p_restaurant_id, jsonb_build_array(jsonb_build_object(
        'ingredient_id', v_row.id, 'type', 'INITIAL', 'quantity', v_qty, 'unit_cost', v_cost)));
    end if;
  end loop;
end;
$$;

create or replace function public.archive_ingredient(p_ingredient_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_row    public.ingredients%rowtype;
  v_dishes text;
begin
  select * into v_row from public.ingredients where id = p_ingredient_id;
  perform public.inventory_guard(v_row.restaurant_id);
  perform public.inventory_lock(v_row.restaurant_id);

  select string_agg(x.name, ', ') into v_dishes from (
    select distinct p.name from public.recipe_items ri
    join public.recipes r on r.variant_id = ri.variant_id
    join public.products p on p.id = r.product_id
    where ri.ingredient_id = p_ingredient_id order by p.name limit 4
  ) x;
  if v_dishes is not null then
    raise exception 'Lo usan estas recetas: %. Quítalo de ahí primero', v_dishes;
  end if;

  if not exists (select 1 from public.stock_movements where ingredient_id = p_ingredient_id and type <> 'INITIAL') then
    -- Nunca se usó: se borra de verdad.
    delete from public.stock_movements where ingredient_id = p_ingredient_id;
    delete from public.ingredients where id = p_ingredient_id;
  else
    update public.ingredients set active = false where id = p_ingredient_id;
  end if;

  insert into public.audit_logs (restaurant_id, user_id, action, entity_type, entity_id, metadata)
  values (v_row.restaurant_id, auth.uid(), 'DELETE', 'INGREDIENT', p_ingredient_id,
          jsonb_build_object('name', v_row.name, 'stock', v_row.stock_qty));
end;
$$;

create or replace function public.list_stock_movements(p_ingredient_id uuid, p_limit integer default 50, p_before_id bigint default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_restaurant_id uuid;
begin
  select restaurant_id into v_restaurant_id from public.ingredients where id = p_ingredient_id;
  perform public.inventory_guard(v_restaurant_id);

  return coalesce((
    select jsonb_agg(x.j order by x.id desc) from (
      select m.id, jsonb_build_object(
        'id', m.id, 'type', m.type, 'quantity', m.quantity, 'unit_cost', m.unit_cost,
        'stock_after', m.stock_after, 'created_at', m.created_at,
        'by', (select pr.full_name from public.profiles pr where pr.id = m.created_by),
        'detail', case
          when m.order_item_id is not null then oi.quantity || ' × ' || oi.product_name
          when m.purchase_id is not null then
            'Compra ' || pu.number || coalesce(' · ' || s.name, '')
          when m.count_id is not null then 'Conteo ' || c.number
        end
      ) as j
      from public.stock_movements m
      left join public.order_items oi on oi.id = m.order_item_id
      left join public.purchases pu on pu.id = m.purchase_id
      left join public.suppliers s on s.id = pu.supplier_id
      left join public.inventory_counts c on c.id = m.count_id
      where m.ingredient_id = p_ingredient_id and (p_before_id is null or m.id < p_before_id)
      order by m.id desc
      limit least(greatest(coalesce(p_limit, 50), 1), 200)
    ) x
  ), '[]'::jsonb);
end;
$$;

-- 6. Recetas ------------------------------------------------------------------

create or replace function public.get_recipes(p_restaurant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  perform public.inventory_guard(p_restaurant_id);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'variant_id', v.id, 'product_id', p.id, 'name', p.name, 'variant_name', nullif(v.name, ''),
      'category', c.name, 'price', v.price,
      'tracks', r.tracks,
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
          'ingredient_id', ri.ingredient_id, 'quantity', ri.quantity, 'unit', ri.unit,
          'stock_quantity', ri.stock_quantity
        ) order by ri.position)
        from public.recipe_items ri where ri.variant_id = v.id
      ), '[]'::jsonb)
    ) order by c.position nulls last, c.name, p.position, p.name, v.position)
    from public.product_variants v
    join public.products p on p.id = v.product_id and p.active
    left join public.categories c on c.id = p.category_id
    left join public.recipes r on r.variant_id = v.id
    where p.restaurant_id = p_restaurant_id
  ), '[]'::jsonb);
end;
$$;

-- Guarda una o varias. [{variant_id, tracks, items: [{ingredient_id, quantity, unit}]}]
create or replace function public.save_recipes(p_restaurant_id uuid, p_recipes jsonb)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_recipe  jsonb;
  v_item    jsonb;
  v_variant record;
  v_ing     public.ingredients%rowtype;
  v_tracks  boolean;
  v_pos     integer;
  v_qty     numeric(14,4);
begin
  perform public.inventory_guard(p_restaurant_id);
  if p_recipes is null or jsonb_typeof(p_recipes) <> 'array' or jsonb_array_length(p_recipes) not between 1 and 300 then
    raise exception 'No hay recetas que guardar';
  end if;
  perform public.inventory_lock(p_restaurant_id);

  for v_recipe in select value from jsonb_array_elements(p_recipes) loop
    select v.id, v.product_id, p.name into v_variant
    from public.product_variants v join public.products p on p.id = v.product_id
    where v.id = (v_recipe ->> 'variant_id')::uuid and p.restaurant_id = p_restaurant_id;
    if not found then
      raise exception 'El plato no existe en esta carta';
    end if;

    v_tracks := coalesce((v_recipe ->> 'tracks')::boolean, false);
    if v_tracks and coalesce(jsonb_array_length(v_recipe -> 'items'), 0) not between 1 and 30 then
      raise exception 'Agrega al menos un insumo a «%», o márcalo como «No descuenta»', v_variant.name;
    end if;

    insert into public.recipes (variant_id, product_id, restaurant_id, tracks, updated_by, updated_at)
    values (v_variant.id, v_variant.product_id, p_restaurant_id, v_tracks, auth.uid(), now())
    on conflict (variant_id) do update
      set tracks = excluded.tracks, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
    delete from public.recipe_items where variant_id = v_variant.id;
    continue when not v_tracks;

    v_pos := 0;
    for v_item in select value from jsonb_array_elements(v_recipe -> 'items') loop
      select * into v_ing from public.ingredients
      where id = (v_item ->> 'ingredient_id')::uuid and restaurant_id = p_restaurant_id and active;
      if not found then
        raise exception 'Un insumo de «%» ya no existe', v_variant.name;
      end if;
      v_qty := round((v_item ->> 'quantity')::numeric, 4);
      if v_qty is null or v_qty <= 0 then
        raise exception 'Escribe cuánto «%» lleva «%»', v_ing.name, v_variant.name;
      end if;
      begin
        insert into public.recipe_items (variant_id, ingredient_id, restaurant_id, quantity, unit, stock_quantity, position)
        values (v_variant.id, v_ing.id, p_restaurant_id, v_qty, v_item ->> 'unit',
                public.inventory_convert(v_qty, v_item ->> 'unit', v_ing.unit), v_pos);
      exception when unique_violation then
        raise exception '«%» está dos veces en «%»', v_ing.name, v_variant.name;
      end;
      v_pos := v_pos + 1;
    end loop;
  end loop;

  -- Un plato que el inventario había marcado agotado vuelve si con la receta
  -- nueva ya alcanza, o si dejó de descontar.
  update public.availability a set available = true, auto_sold_out = false
  where a.restaurant_id = p_restaurant_id and a.item_type = 'variant' and a.auto_sold_out and not a.available
    and a.item_id in (select (value ->> 'variant_id')::uuid from jsonb_array_elements(p_recipes))
    and not exists (
      select 1 from public.recipe_items ri join public.ingredients i on i.id = ri.ingredient_id
      where ri.variant_id = a.item_id and i.stock_qty < round(ri.stock_quantity, 4)
    );

  insert into public.audit_logs (restaurant_id, user_id, action, entity_type, entity_id, metadata)
  values (p_restaurant_id, auth.uid(), 'UPDATE', 'RECIPE', null,
          jsonb_build_object('action', 'SAVE_RECIPES', 'count', jsonb_array_length(p_recipes)));
end;
$$;

-- 7. Activar ------------------------------------------------------------------

-- Activa, pausa o cambia el agotado automático. Activar exige el arranque
-- completo (insumos, stock inicial y todos los platos resueltos).
create or replace function public.set_inventory_settings(p_restaurant_id uuid, p_enabled boolean, p_auto_sold_out boolean)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_was_enabled boolean;
  v_was_auto    boolean;
  v_missing     integer;
begin
  perform public.inventory_guard(p_restaurant_id);
  if p_enabled is null or p_auto_sold_out is null then
    raise exception 'Faltan datos';
  end if;
  perform public.inventory_lock(p_restaurant_id);

  select enabled, auto_sold_out into v_was_enabled, v_was_auto
  from public.inventory_settings where restaurant_id = p_restaurant_id for update;

  if p_enabled and not coalesce(v_was_enabled, false) then
    if not exists (select 1 from public.ingredients where restaurant_id = p_restaurant_id and active) then
      raise exception 'Primero agrega tus insumos';
    end if;
    select count(*) into v_missing from public.ingredients
    where restaurant_id = p_restaurant_id and active and initialized_at is null;
    if v_missing > 0 then
      raise exception 'Falta decir cuánto hay de % insumo(s)', v_missing;
    end if;
    select count(*) into v_missing
    from public.product_variants v join public.products p on p.id = v.product_id and p.active
    where p.restaurant_id = p_restaurant_id
      and not exists (select 1 from public.recipes r where r.variant_id = v.id);
    if v_missing > 0 then
      raise exception 'Faltan % plato(s) por resolver: ponles receta o márcalos «No descuenta»', v_missing;
    end if;
  end if;

  insert into public.inventory_settings (restaurant_id, enabled, enabled_at, auto_sold_out, updated_at)
  values (p_restaurant_id, p_enabled, case when p_enabled then now() end, p_auto_sold_out, now())
  on conflict (restaurant_id) do update set
    enabled = excluded.enabled,
    enabled_at = case when excluded.enabled and not inventory_settings.enabled then now() else inventory_settings.enabled_at end,
    auto_sold_out = excluded.auto_sold_out,
    updated_at = now();

  if p_enabled and p_auto_sold_out then
    -- Al activar (o volver a prender el agotado automático) se marca lo que hoy no alcanza.
    if not (coalesce(v_was_enabled, false) and coalesce(v_was_auto, false)) then
      insert into public.availability (restaurant_id, item_type, item_id, available, auto_sold_out)
      select p_restaurant_id, 'variant', x.variant_id, false, true
      from (
        select ri.variant_id from public.recipe_items ri
        join public.recipes r on r.variant_id = ri.variant_id and r.tracks
        join public.products p on p.id = r.product_id and p.active
        join public.ingredients i on i.id = ri.ingredient_id
        where ri.restaurant_id = p_restaurant_id
        group by ri.variant_id
        having not bool_and(i.stock_qty >= round(ri.stock_quantity, 4))
      ) x
      order by x.variant_id
      on conflict (restaurant_id, item_type, item_id)
      do update set available = false, auto_sold_out = true
      where public.availability.available;
    end if;
  else
    -- Pausado: lo que el sistema marcó agotado vuelve a la carta.
    update public.availability set available = true, auto_sold_out = false
    where restaurant_id = p_restaurant_id and auto_sold_out and not available;
  end if;

  insert into public.audit_logs (restaurant_id, user_id, action, entity_type, entity_id, metadata)
  values (p_restaurant_id, auth.uid(), 'UPDATE', 'INVENTORY', null,
          jsonb_build_object('action', 'INVENTORY_SETTINGS', 'enabled', p_enabled, 'auto_sold_out', p_auto_sold_out));
end;
$$;

-- 8. Proveedores --------------------------------------------------------------

create or replace function public.save_supplier(
  p_restaurant_id uuid, p_supplier_id uuid, p_name text,
  p_tax_id text default null, p_phone text default null, p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_row  public.suppliers%rowtype;
begin
  perform public.inventory_guard(p_restaurant_id);
  if length(v_name) not between 2 and 80 then
    raise exception 'Escribe el nombre del proveedor';
  end if;
  if exists (select 1 from public.suppliers where restaurant_id = p_restaurant_id and active
               and lower(name) = lower(v_name) and id is distinct from p_supplier_id) then
    raise exception 'Ya tienes un proveedor llamado «%»', v_name;
  end if;

  if p_supplier_id is null then
    insert into public.suppliers (restaurant_id, name, tax_id, phone, notes)
    values (p_restaurant_id, v_name, nullif(btrim(p_tax_id), ''), nullif(btrim(p_phone), ''), nullif(btrim(p_notes), ''))
    returning * into v_row;
  else
    update public.suppliers
    set name = v_name, tax_id = nullif(btrim(p_tax_id), ''), phone = nullif(btrim(p_phone), ''), notes = nullif(btrim(p_notes), '')
    where id = p_supplier_id and restaurant_id = p_restaurant_id and active
    returning * into v_row;
    if not found then
      raise exception 'Proveedor no encontrado';
    end if;
  end if;

  insert into public.audit_logs (restaurant_id, user_id, action, entity_type, entity_id, metadata)
  values (p_restaurant_id, auth.uid(),
          case when p_supplier_id is null then 'CREATE' else 'UPDATE' end::public.audit_action,
          'SUPPLIER', v_row.id, jsonb_build_object('name', v_name));
  return jsonb_build_object('id', v_row.id, 'name', v_row.name, 'tax_id', v_row.tax_id,
                            'phone', v_row.phone, 'notes', v_row.notes);
end;
$$;

create or replace function public.archive_supplier(p_supplier_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_row public.suppliers%rowtype;
begin
  select * into v_row from public.suppliers where id = p_supplier_id;
  perform public.inventory_guard(v_row.restaurant_id);
  if exists (select 1 from public.purchases
             where supplier_id = p_supplier_id and status = 'POSTED' and paid_at is null) then
    raise exception 'Todavía le debes a «%»: marca esas compras como pagadas primero', v_row.name;
  end if;
  update public.suppliers set active = false where id = p_supplier_id;
  insert into public.audit_logs (restaurant_id, user_id, action, entity_type, entity_id, metadata)
  values (v_row.restaurant_id, auth.uid(), 'DELETE', 'SUPPLIER', p_supplier_id, jsonb_build_object('name', v_row.name));
end;
$$;

create or replace function public.list_suppliers(p_restaurant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  perform public.inventory_guard(p_restaurant_id);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'name', s.name, 'tax_id', s.tax_id, 'phone', s.phone, 'notes', s.notes,
      'purchases', coalesce(x.n, 0), 'total', coalesce(x.total, 0),
      'owed', coalesce(x.owed, 0), 'last_on', x.last_on
    ) order by lower(s.name))
    from public.suppliers s
    left join (
      select supplier_id, count(*) as n, sum(total) as total,
             sum(total) filter (where paid_at is null) as owed, max(purchased_on) as last_on
      from public.purchases
      where restaurant_id = p_restaurant_id and status = 'POSTED' and supplier_id is not null
      group by supplier_id
    ) x on x.supplier_id = s.id
    where s.restaurant_id = p_restaurant_id and s.active
  ), '[]'::jsonb);
end;
$$;

-- 9. Compras ------------------------------------------------------------------

-- Caja abierta de quien paga en efectivo. Se bloquea ANTES que el inventario.
create or replace function public.inventory_cash_session(p_restaurant_id uuid)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_ids uuid[];
begin
  select array_agg(s.id) into v_ids from (
    select id from public.cash_sessions
    where restaurant_id = p_restaurant_id and status = 'OPEN'
    order by id for update
  ) s;
  if coalesce(cardinality(v_ids), 0) = 0 then
    raise exception 'La caja está cerrada. Ábrela para usar efectivo, o elige otra forma de pago';
  end if;
  if cardinality(v_ids) > 1 then
    raise exception 'Hay varias cajas abiertas: registra el pago desde la caja que corresponde';
  end if;
  return v_ids[1];
end;
$$;

create or replace function public.purchase_json(p_purchase_id uuid)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  select jsonb_build_object(
    'id', p.id, 'number', p.number, 'status', p.status, 'total', p.total,
    'invoice_number', p.invoice_number, 'purchased_on', p.purchased_on,
    'payment_method', p.payment_method, 'paid_with', p.paid_with, 'paid_at', p.paid_at,
    'note', p.note, 'created_at', p.created_at, 'void_reason', p.void_reason,
    'supplier_id', p.supplier_id, 'supplier_name', s.name,
    'created_by_name', (select pr.full_name from public.profiles pr where pr.id = p.created_by),
    'items', (
      select jsonb_agg(jsonb_build_object(
        'ingredient_id', pi.ingredient_id, 'name', i.name, 'unit', i.unit, 'category', i.category,
        'quantity', pi.quantity, 'total_cost', pi.total_cost, 'unit_cost', pi.unit_cost
      ) order by pi.position)
      from public.purchase_items pi join public.ingredients i on i.id = pi.ingredient_id
      where pi.purchase_id = p.id
    )
  )
  from public.purchases p
  left join public.suppliers s on s.id = p.supplier_id
  where p.id = p_purchase_id;
$$;

-- p_items: [{ingredient_id, quantity, total_cost}] en la medida del insumo.
create or replace function public.create_purchase(
  p_restaurant_id   uuid,
  p_supplier_id     uuid,
  p_items           jsonb,
  p_payment_method  text,
  p_purchased_on    date,
  p_idempotency_key uuid,
  p_invoice_number  text default null,
  p_note            text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_id       uuid;
  v_number   integer;
  v_session  uuid;
  v_total    numeric(10,2) := 0;
  v_item     jsonb;
  v_qty      numeric(14,4);
  v_cost     numeric(10,2);
  v_ing      record;
  v_seen     uuid[] := '{}';
  v_lines    jsonb := '[]'::jsonb;
  v_moves    jsonb;
  v_movement jsonb;
  v_supplier text;
  v_today    date;
begin
  perform public.inventory_guard(p_restaurant_id);
  if p_idempotency_key is null then
    raise exception 'Falta la clave de la compra';
  end if;
  select id into v_id from public.purchases
  where restaurant_id = p_restaurant_id and idempotency_key = p_idempotency_key;
  if found then
    return public.purchase_json(v_id) || jsonb_build_object('replayed', true);
  end if;

  if p_payment_method is null or p_payment_method not in ('cash', 'transfer', 'credit') then
    raise exception 'Elige cómo se pagó la compra';
  end if;
  v_today := public.business_today(p_restaurant_id);
  if p_purchased_on is null or p_purchased_on > v_today + 1 or p_purchased_on < v_today - 365 then
    raise exception 'Revisa la fecha de la compra';
  end if;
  if p_supplier_id is not null then
    select name into v_supplier from public.suppliers
    where id = p_supplier_id and restaurant_id = p_restaurant_id and active;
    if not found then
      raise exception 'Proveedor no encontrado';
    end if;
  elsif p_payment_method = 'credit' then
    raise exception 'Para comprar a crédito elige a qué proveedor le debes';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'Agrega al menos un insumo a la compra';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    select i.id, i.name into v_ing from public.ingredients i
    where i.id = (v_item ->> 'ingredient_id')::uuid and i.restaurant_id = p_restaurant_id and i.active;
    if not found then
      raise exception 'Insumo no encontrado';
    end if;
    if v_ing.id = any(v_seen) then
      raise exception '«%» está dos veces en la compra', v_ing.name;
    end if;
    v_seen := v_seen || v_ing.id;
    v_qty  := round((v_item ->> 'quantity')::numeric, 4);
    v_cost := round((v_item ->> 'total_cost')::numeric, 2);
    if v_qty is null or v_qty <= 0 then
      raise exception 'Escribe cuánto llegó de «%»', v_ing.name;
    end if;
    if v_cost is null or v_cost < 0 then
      raise exception 'Escribe cuánto costó «%»', v_ing.name;
    end if;
    v_total := v_total + v_cost;
    v_lines := v_lines || jsonb_build_object(
      'ingredient_id', v_ing.id, 'quantity', v_qty, 'total_cost', v_cost, 'unit_cost', round(v_cost / v_qty, 6));
  end loop;

  -- La caja va antes que el candado de inventario. Doble toque: el segundo
  -- espera el candado y después encuentra la primera compra.
  if p_payment_method = 'cash' and v_total > 0 then
    v_session := public.inventory_cash_session(p_restaurant_id);
  else
    perform public.inventory_lock(p_restaurant_id);
  end if;
  select id into v_id from public.purchases
  where restaurant_id = p_restaurant_id and idempotency_key = p_idempotency_key;
  if found then
    return public.purchase_json(v_id) || jsonb_build_object('replayed', true);
  end if;
  if v_session is not null then
    v_movement := public.add_cash_movement(
      v_session, 'OUT', 'SUPPLIER_PAYMENT', v_total, 'Compra', gen_random_uuid());
    perform public.inventory_lock(p_restaurant_id);
  end if;

  select coalesce(max(number), 0) + 1 into v_number from public.purchases where restaurant_id = p_restaurant_id;
  insert into public.purchases (
    restaurant_id, number, supplier_id, total, invoice_number, purchased_on,
    payment_method, paid_with, paid_at, note, idempotency_key, created_by
  ) values (
    p_restaurant_id, v_number, p_supplier_id, v_total, nullif(btrim(p_invoice_number), ''), p_purchased_on,
    p_payment_method,
    case when p_payment_method <> 'credit' then p_payment_method end,
    case when p_payment_method <> 'credit' then now() end,
    nullif(btrim(p_note), ''), p_idempotency_key, auth.uid()
  ) returning id into v_id;

  insert into public.purchase_items (purchase_id, ingredient_id, restaurant_id, quantity, total_cost, unit_cost, position)
  select v_id, (l.value ->> 'ingredient_id')::uuid, p_restaurant_id, (l.value ->> 'quantity')::numeric,
         (l.value ->> 'total_cost')::numeric, (l.value ->> 'unit_cost')::numeric, l.ordinality - 1
  from jsonb_array_elements(v_lines) with ordinality l;

  if v_movement is not null then
    update public.cash_movements
    set purchase_id = v_id, description = 'Compra ' || v_number || coalesce(' · ' || v_supplier, '')
    where id = (v_movement ->> 'id')::uuid;
  end if;

  select jsonb_agg(l.value || jsonb_build_object('type', 'PURCHASE', 'purchase_id', v_id) order by l.ordinality)
  into v_moves from jsonb_array_elements(v_lines) with ordinality l;
  perform public.inventory_apply(p_restaurant_id, v_moves);
  -- Un insumo creado al vuelo queda iniciado con su primera compra.
  update public.ingredients set initialized_at = now() where id = any(v_seen) and initialized_at is null;

  insert into public.audit_logs (restaurant_id, user_id, action, entity_type, entity_id, metadata)
  values (p_restaurant_id, auth.uid(), 'CREATE', 'PURCHASE', v_id,
          jsonb_build_object('number', v_number, 'total', v_total, 'payment_method', p_payment_method,
                             'supplier', v_supplier, 'items', jsonb_array_length(v_lines)));
  return public.purchase_json(v_id) || jsonb_build_object('replayed', false);
end;
$$;

-- Paga una compra que quedó a crédito.
create or replace function public.pay_purchase(p_purchase_id uuid, p_paid_with text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_restaurant_id uuid;
  v_session       uuid;
  v_row           public.purchases%rowtype;
  v_movement      jsonb;
begin
  select restaurant_id into v_restaurant_id from public.purchases where id = p_purchase_id;
  perform public.inventory_guard(v_restaurant_id);
  if p_paid_with is null or p_paid_with not in ('cash', 'transfer') then
    raise exception 'Elige cómo se pagó';
  end if;
  if p_paid_with = 'cash' then
    v_session := public.inventory_cash_session(v_restaurant_id);
  end if;

  select * into v_row from public.purchases where id = p_purchase_id for update;
  if v_row.status = 'VOID' then
    raise exception 'La compra está anulada';
  end if;
  if v_row.paid_at is not null then
    raise exception 'Esta compra ya está pagada';
  end if;

  if v_session is not null and v_row.total > 0 then
    v_movement := public.add_cash_movement(
      v_session, 'OUT', 'SUPPLIER_PAYMENT', v_row.total, 'Pago de la compra ' || v_row.number, gen_random_uuid());
    update public.cash_movements set purchase_id = v_row.id where id = (v_movement ->> 'id')::uuid;
  end if;
  update public.purchases set paid_with = p_paid_with, paid_at = now() where id = v_row.id;

  insert into public.audit_logs (restaurant_id, user_id, action, entity_type, entity_id, metadata)
  values (v_restaurant_id, auth.uid(), 'UPDATE', 'PURCHASE', v_row.id,
          jsonb_build_object('action', 'PAY_PURCHASE', 'number', v_row.number, 'total', v_row.total, 'paid_with', p_paid_with));
  return public.purchase_json(v_row.id);
end;
$$;

-- Anula: saca del stock lo que entró y, si se pagó con la caja, el efectivo vuelve.
create or replace function public.void_purchase(p_purchase_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_restaurant_id uuid;
  v_paid_with     text;
  v_session       uuid;
  v_reason        text := btrim(coalesce(p_reason, ''));
  v_row           public.purchases%rowtype;
  v_movement      jsonb;
  v_moves         jsonb;
begin
  select restaurant_id, paid_with into v_restaurant_id, v_paid_with from public.purchases where id = p_purchase_id;
  perform public.inventory_guard(v_restaurant_id);
  if length(v_reason) not between 3 and 200 then
    raise exception 'Escribe por qué la anulas (mínimo 3 letras)';
  end if;
  if v_paid_with = 'cash' then
    v_session := public.inventory_cash_session(v_restaurant_id);
  end if;

  select * into v_row from public.purchases where id = p_purchase_id for update;
  if v_row.status = 'VOID' then
    raise exception 'La compra ya está anulada';
  end if;
  if v_row.paid_with is distinct from v_paid_with then
    raise exception 'La compra cambió mientras la anulabas: intenta de nuevo';
  end if;

  if v_session is not null and v_row.total > 0 then
    v_movement := public.add_cash_movement(
      v_session, 'IN', 'OTHER', v_row.total, 'Anulación de la compra ' || v_row.number, gen_random_uuid());
    update public.cash_movements set purchase_id = v_row.id where id = (v_movement ->> 'id')::uuid;
  end if;

  perform public.inventory_lock(v_restaurant_id);
  select jsonb_agg(jsonb_build_object('ingredient_id', ingredient_id, 'type', 'PURCHASE_VOID',
                                      'quantity', -quantity, 'unit_cost', unit_cost, 'purchase_id', v_row.id)
                   order by position)
  into v_moves from public.purchase_items where purchase_id = v_row.id;
  perform public.inventory_apply(v_restaurant_id, v_moves);

  update public.purchases
  set status = 'VOID', voided_by = auth.uid(), voided_at = now(), void_reason = v_reason
  where id = v_row.id;

  insert into public.audit_logs (restaurant_id, user_id, action, entity_type, entity_id, metadata)
  values (v_restaurant_id, auth.uid(), 'DELETE', 'PURCHASE', v_row.id,
          jsonb_build_object('action', 'VOID_PURCHASE', 'security_event', true, 'number', v_row.number,
                             'amount', v_row.total, 'reason', v_reason));
  return public.purchase_json(v_row.id);
end;
$$;

-- Últimas compras, más todas las que se deben.
create or replace function public.list_purchases(p_restaurant_id uuid, p_limit integer default 100)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  perform public.inventory_guard(p_restaurant_id);
  return coalesce((
    select jsonb_agg(public.purchase_json(x.id) order by x.number desc)
    from (
      (select p.id, p.number from public.purchases p
       where p.restaurant_id = p_restaurant_id
       order by p.number desc limit least(greatest(coalesce(p_limit, 100), 1), 300))
      union
      select p.id, p.number from public.purchases p
      where p.restaurant_id = p_restaurant_id and p.paid_at is null and p.status = 'POSTED'
    ) x
  ), '[]'::jsonb);
end;
$$;

-- 10. Conteo ------------------------------------------------------------------

-- p_items: [{ingredient_id, seen, counted}]. `seen` es lo que decía el sistema
-- cuando se escribió el conteo: se aplica la DIFERENCIA, así una venta que
-- entró mientras se contaba no se pierde ni se descuenta dos veces.
create or replace function public.post_inventory_count(
  p_restaurant_id uuid, p_items jsonb, p_idempotency_key uuid, p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_id     uuid;
  v_number integer;
  v_moves  jsonb;
  v_value  numeric(12,2);
begin
  perform public.inventory_guard(p_restaurant_id);
  if p_idempotency_key is null then
    raise exception 'Falta la clave del conteo';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 300 then
    raise exception 'Cuenta al menos un insumo';
  end if;
  perform public.inventory_lock(p_restaurant_id);

  select id, number into v_id, v_number from public.inventory_counts
  where restaurant_id = p_restaurant_id and idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('id', v_id, 'number', v_number, 'replayed', true);
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_items) e
    left join public.ingredients i
      on i.id = (e.value ->> 'ingredient_id')::uuid and i.restaurant_id = p_restaurant_id and i.active
    where i.id is null or (e.value ->> 'counted')::numeric is null or (e.value ->> 'counted')::numeric < 0
       or (e.value ->> 'seen')::numeric is null
  ) then
    raise exception 'Revisa las cantidades del conteo';
  end if;

  select coalesce(max(number), 0) + 1 into v_number from public.inventory_counts where restaurant_id = p_restaurant_id;
  insert into public.inventory_counts (restaurant_id, number, items_count, note, idempotency_key, created_by)
  values (p_restaurant_id, v_number, jsonb_array_length(p_items), nullif(btrim(p_note), ''), p_idempotency_key, auth.uid())
  returning id into v_id;

  begin
    insert into public.inventory_count_items (count_id, ingredient_id, restaurant_id, expected_qty, counted_qty, unit_cost)
    select v_id, i.id, p_restaurant_id, round((e.value ->> 'seen')::numeric, 4),
           round((e.value ->> 'counted')::numeric, 4), i.avg_cost
    from jsonb_array_elements(p_items) e
    join public.ingredients i on i.id = (e.value ->> 'ingredient_id')::uuid;
  exception when unique_violation then
    raise exception 'Un insumo está dos veces en el conteo';
  end;

  select jsonb_agg(jsonb_build_object('ingredient_id', ingredient_id, 'type', 'COUNT',
                                      'quantity', counted_qty - expected_qty, 'count_id', v_id) order by ingredient_id),
         round(coalesce(sum((counted_qty - expected_qty) * unit_cost), 0), 2)
  into v_moves, v_value
  from public.inventory_count_items where count_id = v_id;
  perform public.inventory_apply(p_restaurant_id, v_moves);
  update public.inventory_counts set diff_value = v_value where id = v_id;
  update public.ingredients set initialized_at = now()
  where initialized_at is null
    and id in (select ingredient_id from public.inventory_count_items where count_id = v_id);

  insert into public.audit_logs (restaurant_id, user_id, action, entity_type, entity_id, metadata)
  values (p_restaurant_id, auth.uid(), 'CREATE', 'INVENTORY_COUNT', v_id,
          jsonb_build_object('number', v_number, 'items', jsonb_array_length(p_items), 'diff_value', v_value));
  return jsonb_build_object('id', v_id, 'number', v_number, 'diff_value', v_value, 'replayed', false);
end;
$$;

create or replace function public.list_inventory_counts(p_restaurant_id uuid, p_limit integer default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  perform public.inventory_guard(p_restaurant_id);
  return coalesce((
    select jsonb_agg(x.j order by x.number desc) from (
      select c.number, jsonb_build_object(
        'id', c.id, 'number', c.number, 'created_at', c.created_at, 'diff_value', c.diff_value,
        'items_count', c.items_count, 'note', c.note,
        'by', (select pr.full_name from public.profiles pr where pr.id = c.created_by),
        'differences', coalesce((
          select jsonb_agg(jsonb_build_object(
            'name', i.name, 'unit', i.unit, 'expected', ci.expected_qty, 'counted', ci.counted_qty,
            'value', round((ci.counted_qty - ci.expected_qty) * ci.unit_cost, 2)
          ) order by abs((ci.counted_qty - ci.expected_qty) * ci.unit_cost) desc, i.name)
          from public.inventory_count_items ci join public.ingredients i on i.id = ci.ingredient_id
          where ci.count_id = c.id and ci.counted_qty <> ci.expected_qty
        ), '[]'::jsonb)
      ) as j
      from public.inventory_counts c
      where c.restaurant_id = p_restaurant_id
      order by c.number desc
      limit least(greatest(coalesce(p_limit, 20), 1), 100)
    ) x
  ), '[]'::jsonb);
end;
$$;

-- 11. Avisos ------------------------------------------------------------------

-- Lo que se acabó o queda poco (tarjeta de Hoy y contador del menú).
create or replace function public.get_inventory_alerts(p_restaurant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  perform public.inventory_guard(p_restaurant_id);
  if not exists (select 1 from public.inventory_settings where restaurant_id = p_restaurant_id and enabled) then
    return jsonb_build_object('enabled', false, 'items', '[]'::jsonb);
  end if;
  return jsonb_build_object('enabled', true, 'items', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', i.id, 'name', i.name, 'unit', i.unit, 'category', i.category,
      'stock_qty', i.stock_qty, 'min_stock', i.min_stock
    ) order by (i.stock_qty > 0), i.stock_qty / nullif(i.min_stock, 0), i.name)
    from public.ingredients i
    where i.restaurant_id = p_restaurant_id and i.active
      and (i.stock_qty <= 0 or i.stock_qty <= i.min_stock)
  ), '[]'::jsonb));
end;
$$;

-- 12. Permisos ----------------------------------------------------------------

do $$
declare
  v_fn regprocedure;
begin
  -- Internas: nadie las llama desde fuera.
  foreach v_fn in array array[
    'public.inventory_unit_factor(text)', 'public.inventory_unit_kind(text)',
    'public.inventory_convert(numeric, text, text)',
    'public.inventory_guard(uuid)', 'public.inventory_lock(uuid)',
    'public.inventory_refresh_sold_out(uuid, jsonb)', 'public.inventory_apply(uuid, jsonb)',
    'public.inventory_sync_order(uuid)', 'public.trg_inventory_sync_order()',
    'public.trg_availability_manual_override()',
    'public.inventory_cash_session(uuid)', 'public.purchase_json(uuid)'
  ]::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', v_fn);
    execute format('grant execute on function %s to service_role', v_fn);
  end loop;

  foreach v_fn in array array[
    'public.get_inventory(uuid)', 'public.add_ingredients(uuid, jsonb)',
    'public.save_ingredient(uuid, uuid, text, text, text, numeric, text, numeric, numeric, numeric)',
    'public.set_initial_stock(uuid, jsonb)', 'public.archive_ingredient(uuid)',
    'public.list_stock_movements(uuid, integer, bigint)',
    'public.get_recipes(uuid)', 'public.save_recipes(uuid, jsonb)',
    'public.set_inventory_settings(uuid, boolean, boolean)',
    'public.save_supplier(uuid, uuid, text, text, text, text)', 'public.archive_supplier(uuid)',
    'public.list_suppliers(uuid)',
    'public.create_purchase(uuid, uuid, jsonb, text, date, uuid, text, text)',
    'public.pay_purchase(uuid, text)', 'public.void_purchase(uuid, text)', 'public.list_purchases(uuid, integer)',
    'public.post_inventory_count(uuid, jsonb, uuid, text)', 'public.list_inventory_counts(uuid, integer)',
    'public.get_inventory_alerts(uuid)'
  ]::regprocedure[] loop
    execute format('revoke all on function %s from public, anon', v_fn);
    execute format('grant execute on function %s to authenticated, service_role', v_fn);
  end loop;
end;
$$;
