-- Gastos con categoría y ganancia real. Necesita 20261217120000_inventario.
--
--   1. expenses: gastos del negocio (gas, sueldos, arriendo…), pagados con la
--      caja (sale como movimiento "Gasto") o por transferencia.
--   2. report_profit: vendido − costo de lo vendido − gastos. El costo sale de
--      la receta al momento de vender (order_items.unit_cost).
--   3. Arreglo: los reportes por plato y por categoría sumaban los productos
--      CANCELADOS de un pedido entregado. Ya no.

-- 1. Gastos -------------------------------------------------------------------

create table if not exists public.expenses (
  id              uuid primary key default gen_random_uuid(),
  restaurant_id   uuid not null references public.restaurants(id) on delete restrict,
  category        text not null check (category in (
                    'mercado', 'sueldos', 'arriendo', 'luz', 'agua', 'gas', 'internet', 'limpieza',
                    'transporte', 'mantenimiento', 'publicidad', 'impuestos', 'otros')),
  amount          numeric(10,2) not null check (amount > 0),
  description     text check (description is null or length(description) <= 200),
  spent_on        date not null,
  paid_with       text not null check (paid_with in ('cash', 'transfer')),
  status          text not null default 'POSTED' check (status in ('POSTED', 'VOID')),
  idempotency_key uuid not null,
  created_by      uuid,
  created_at      timestamptz not null default now(),
  voided_by       uuid,
  voided_at       timestamptz,
  constraint expenses_idempotency_uq unique (restaurant_id, idempotency_key)
);
create index if not exists expenses_restaurant_date_idx on public.expenses (restaurant_id, spent_on desc, created_at desc);

alter table public.expenses enable row level security;
drop policy if exists expenses_select_managers on public.expenses;
create policy expenses_select_managers on public.expenses for select to authenticated
  using (public.user_has_restaurant_role(restaurant_id, 'OWNER') or public.user_has_restaurant_role(restaurant_id, 'ADMIN'));
revoke all on table public.expenses from anon, authenticated;
grant select on table public.expenses to authenticated;
grant all on table public.expenses to service_role;

-- cash_movements ya traía purchase_id y expense_id, sin tabla a la que apuntar.
alter table public.cash_movements drop constraint if exists cash_movements_purchase_id_fkey;
alter table public.cash_movements add constraint cash_movements_purchase_id_fkey
  foreign key (purchase_id) references public.purchases(id) on delete set null not valid;
alter table public.cash_movements drop constraint if exists cash_movements_expense_id_fkey;
alter table public.cash_movements add constraint cash_movements_expense_id_fkey
  foreign key (expense_id) references public.expenses(id) on delete set null not valid;
create index if not exists cash_movements_purchase_idx on public.cash_movements (purchase_id) where purchase_id is not null;
create index if not exists cash_movements_expense_idx on public.cash_movements (expense_id) where expense_id is not null;

-- Quien maneja la caja puede anotar un gasto pagado con su efectivo; por
-- transferencia, solo OWNER y ADMIN. `mercado` es lo que no lleva inventario
-- (arroz, aceite, verduras).
create or replace function public.create_expense(
  p_restaurant_id   uuid,
  p_category        text,
  p_amount          numeric,
  p_paid_with       text,
  p_spent_on        date,
  p_idempotency_key uuid,
  p_description     text default null,
  p_cash_session_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_row      public.expenses%rowtype;
  v_amount   numeric(10,2) := round(coalesce(p_amount, 0), 2);
  v_note     text := nullif(btrim(regexp_replace(coalesce(p_description, ''), '\s+', ' ', 'g')), '');
  v_session  uuid;
  v_movement jsonb;
  v_today    date;
  v_spent_on date;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;
  if p_paid_with is distinct from 'cash' or not public.can_handle_cash(p_restaurant_id) then
    perform public.inventory_guard(p_restaurant_id);
  end if;
  if p_idempotency_key is null then
    raise exception 'Falta la clave del gasto';
  end if;
  if p_category is null or p_category not in (
    'mercado', 'sueldos', 'arriendo', 'luz', 'agua', 'gas', 'internet', 'limpieza',
    'transporte', 'mantenimiento', 'publicidad', 'impuestos', 'otros') then
    raise exception 'Elige de qué es el gasto';
  end if;
  if p_category = 'otros' and length(coalesce(v_note, '')) < 3 then
    raise exception 'Escribe de qué fue el gasto';
  end if;
  if length(v_note) > 200 then
    raise exception 'La nota admite hasta 200 letras';
  end if;
  if v_amount <= 0 then
    raise exception 'Escribe cuánto gastaste';
  end if;
  if p_paid_with is null or p_paid_with not in ('cash', 'transfer') then
    raise exception 'Elige con qué se pagó';
  end if;
  v_today := public.business_today(p_restaurant_id);
  v_spent_on := coalesce(p_spent_on, v_today);
  if v_spent_on > v_today + 1 or v_spent_on < v_today - 365 then
    raise exception 'Revisa la fecha del gasto';
  end if;

  if p_paid_with = 'cash' then
    if p_cash_session_id is null then
      v_session := public.inventory_cash_session(p_restaurant_id);
    else
      select id into v_session from public.cash_sessions
      where id = p_cash_session_id and restaurant_id = p_restaurant_id for update;
      if not found then
        raise exception 'Turno de caja no encontrado';
      end if;
    end if;
  end if;
  select * into v_row from public.expenses
  where restaurant_id = p_restaurant_id and idempotency_key = p_idempotency_key;
  if found then
    return to_jsonb(v_row) || jsonb_build_object('replayed', true);
  end if;

  insert into public.expenses (restaurant_id, category, amount, description, spent_on, paid_with, idempotency_key, created_by)
  values (p_restaurant_id, p_category, v_amount, v_note, v_spent_on, p_paid_with, p_idempotency_key, auth.uid())
  returning * into v_row;

  if v_session is not null then
    v_movement := public.add_cash_movement(
      v_session, 'OUT', 'EXPENSE', v_amount, initcap(p_category) || coalesce(' · ' || v_note, ''), gen_random_uuid());
    update public.cash_movements set expense_id = v_row.id where id = (v_movement ->> 'id')::uuid;
  end if;

  insert into public.audit_logs (restaurant_id, user_id, action, entity_type, entity_id, metadata)
  values (p_restaurant_id, auth.uid(), 'CREATE', 'EXPENSE', v_row.id,
          jsonb_build_object('category', p_category, 'amount', v_amount, 'paid_with', p_paid_with));
  return to_jsonb(v_row) || jsonb_build_object('replayed', false);
end;
$$;

-- Anular: si salió de la caja, el efectivo vuelve a la caja abierta.
create or replace function public.void_expense(p_expense_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_row      public.expenses%rowtype;
  v_session  uuid;
  v_movement jsonb;
begin
  select * into v_row from public.expenses where id = p_expense_id;
  perform public.inventory_guard(v_row.restaurant_id);
  if v_row.paid_with = 'cash' then
    v_session := public.inventory_cash_session(v_row.restaurant_id);
  end if;
  select * into v_row from public.expenses where id = p_expense_id for update;
  if v_row.status = 'VOID' then
    raise exception 'El gasto ya está anulado';
  end if;

  update public.expenses set status = 'VOID', voided_by = auth.uid(), voided_at = now() where id = v_row.id;
  if v_session is not null then
    v_movement := public.add_cash_movement(
      v_session, 'IN', 'OTHER', v_row.amount, 'Anulación de gasto · ' || initcap(v_row.category), gen_random_uuid());
    update public.cash_movements set expense_id = v_row.id where id = (v_movement ->> 'id')::uuid;
  end if;

  insert into public.audit_logs (restaurant_id, user_id, action, entity_type, entity_id, metadata)
  values (v_row.restaurant_id, auth.uid(), 'DELETE', 'EXPENSE', v_row.id,
          jsonb_build_object('action', 'VOID_EXPENSE', 'security_event', true,
                             'category', v_row.category, 'amount', v_row.amount));
end;
$$;

-- 2. Ganancia -----------------------------------------------------------------

-- Mismo criterio que Ventas: cuentas cobradas (PAID o CLOSED) por fecha de pago.
create or replace function public.report_profit(p_restaurant_id uuid, p_days integer default 1)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_from     date;
  v_to       date;
  v_start    timestamptz;
  v_end      timestamptz;
  v_sold     numeric;
  v_products jsonb;
  v_cost     numeric;
  v_uncosted numeric;
  v_expenses jsonb;
  v_spent    numeric;
  v_loose    numeric;
  v_supplier numeric;
  v_count    numeric;
begin
  perform public.inventory_guard(p_restaurant_id);
  if p_days is null or p_days not in (1, 7, 30) then
    raise exception 'Periodo no válido';
  end if;
  v_to := public.business_today(p_restaurant_id);
  v_from := v_to - (p_days - 1);
  select b.start_at, b.end_at into v_start, v_end
  from public.business_day_bounds(p_restaurant_id, v_from, v_to) b;

  select coalesce(sum(b.total), 0) into v_sold
  from public.bills b
  where b.restaurant_id = p_restaurant_id and b.status in ('PAID', 'CLOSED')
    and coalesce(b.paid_at, b.closed_at) >= v_start and coalesce(b.paid_at, b.closed_at) < v_end;

  with lines as (
    select oi.product_id, oi.variant_id, oi.product_name, oi.variant_name, oi.quantity, oi.subtotal, oi.unit_cost
    from public.bills b
    join public.orders o on o.table_session_id = b.table_session_id
      and not o.cancelled and o.status not in ('REJECTED', 'CANCELLED')
    join public.order_items oi on oi.order_id = o.id and not oi.cancelled
    where b.restaurant_id = p_restaurant_id and b.status in ('PAID', 'CLOSED')
      and coalesce(b.paid_at, b.closed_at) >= v_start and coalesce(b.paid_at, b.closed_at) < v_end
  ), dishes as (
    select max(l.product_name) || coalesce(' · ' || nullif(max(l.variant_name), ''), '') as name,
           sum(l.quantity) as quantity, sum(l.subtotal) as sold,
           -- Solo se compara con su costo lo que sí tiene costo.
           sum(l.subtotal) filter (where l.unit_cost is not null) as costed_sold,
           sum(l.unit_cost * l.quantity) as cost
    from lines l
    group by coalesce(l.variant_id, l.product_id), case when l.variant_id is null and l.product_id is null then l.product_name end
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'name', d.name, 'quantity', d.quantity, 'sold', d.sold,
           'cost', round(d.cost, 2), 'profit', round(d.costed_sold - d.cost, 2),
           'margin', case when d.costed_sold > 0 then round((d.costed_sold - d.cost) * 100 / d.costed_sold, 1) end
         ) order by (d.cost is null), d.costed_sold - d.cost desc, d.sold desc), '[]'::jsonb),
         coalesce(sum(d.cost), 0),
         coalesce(sum(d.sold - coalesce(d.costed_sold, 0)), 0)
  into v_products, v_cost, v_uncosted
  from dishes d;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', e.id, 'category', e.category, 'amount', e.amount, 'description', e.description,
           'spent_on', e.spent_on, 'paid_with', e.paid_with, 'created_at', e.created_at
         ) order by e.spent_on desc, e.created_at desc), '[]'::jsonb),
         coalesce(sum(e.amount), 0)
  into v_expenses, v_spent
  from public.expenses e
  where e.restaurant_id = p_restaurant_id and e.status = 'POSTED' and e.spent_on between v_from and v_to;

  -- Gastos sacados de la caja antes de que existieran las categorías.
  -- Y pagos a proveedor hechos en Caja sin registrar la compra: no se restan
  -- (el costo sale de las recetas), solo se avisa.
  select coalesce(sum(m.amount) filter (where m.reason = 'EXPENSE' and m.expense_id is null), 0),
         coalesce(sum(m.amount) filter (where m.reason = 'SUPPLIER_PAYMENT' and m.purchase_id is null), 0)
  into v_loose, v_supplier
  from public.cash_movements m
  where m.restaurant_id = p_restaurant_id and m.type = 'OUT'
    and m.created_at >= v_start and m.created_at < v_end;

  -- Lo que el conteo encontró de menos (negativo) o de más.
  select coalesce(round(sum(m.quantity * m.unit_cost), 2), 0) into v_count
  from public.stock_movements m
  where m.restaurant_id = p_restaurant_id and m.type = 'COUNT'
    and m.created_at >= v_start and m.created_at < v_end;

  return jsonb_build_object(
    'days', p_days, 'from', v_from, 'to', v_to,
    'sold', v_sold,
    'cost', round(v_cost, 2),
    'uncosted_sold', v_uncosted,
    'count_difference', v_count,
    'expenses_total', v_spent + v_loose,
    'loose_cash_expenses', v_loose,
    'loose_supplier_payments', v_supplier,
    'profit', round(v_sold - v_cost + v_count - v_spent - v_loose, 2),
    'products', v_products,
    'expenses', v_expenses
  );
end;
$$;

do $$
declare
  v_fn regprocedure;
begin
  foreach v_fn in array array[
    'public.create_expense(uuid, text, numeric, text, date, uuid, text, uuid)',
    'public.void_expense(uuid)', 'public.report_profit(uuid, integer)'
  ]::regprocedure[] loop
    execute format('revoke all on function %s from public, anon', v_fn);
    execute format('grant execute on function %s to authenticated, service_role', v_fn);
  end loop;
end;
$$;

-- 3. Reportes sin productos cancelados ----------------------------------------
-- Se parte de la definición que está en la base y solo se agrega el filtro.

do $$
declare
  v_fn  regprocedure;
  v_def text;
  v_new text;
begin
  foreach v_fn in array array[
    'public.get_sales_report(uuid, integer)', 'public.report_sales_by_product(uuid, date, date)',
    'public.report_sales_by_category(uuid, date, date)', 'public.get_top_products(uuid, integer)'
  ]::regprocedure[] loop
    v_def := pg_get_functiondef(v_fn);
    continue when v_def like '%oi.cancelled%';
    v_new := regexp_replace(
      v_def,
      '(join public\.(?:orders o on o\.id = oi\.order_id|order_items oi on oi\.order_id = o\.id))',
      '\1 and not oi.cancelled', 'g');
    if v_new = v_def then
      raise exception 'No se encontró dónde filtrar cancelados en %', v_fn;
    end if;
    execute v_new;
  end loop;
end;
$$;
