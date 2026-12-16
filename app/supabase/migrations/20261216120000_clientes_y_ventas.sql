-- Clientes, cliente en la cuenta, nombre en la mesa y lista de notas de venta.
--
-- Solo agrega (expand): la app que está en producción sigue funcionando igual.
--   1. public.customers: ficha de clientes del restaurante (cédula, RUC o
--      pasaporte; los mismos datos que después pide la factura del SRI).
--   2. save_customer / list_customers / get_customer: alta, edición, búsqueda
--      e historial (solo OWNER y ADMIN, que es quien cobra).
--   3. set_bill_customer: pone el cliente en la cuenta (copia nombre y
--      número, así la nota de venta no cambia si después se edita la ficha).
--      Sin cliente = consumidor final.
--   4. bill_json agrega `customer`.
--   5. set_table_customer_name: el mesero pone "a nombre de" en la mesa; la
--      comanda lo muestra (get_kitchen_tickets ya lee table_sessions.customer_label).
--   6. list_sales_notes: las notas de venta del periodo (hoy, 7 o 30 días).

-- 1. Tabla ------------------------------------------------------------------

create table if not exists public.customers (
  id             uuid primary key default gen_random_uuid(),
  restaurant_id  uuid not null references public.restaurants(id) on delete cascade,
  id_type        text not null check (id_type in ('CEDULA', 'RUC', 'PASAPORTE')),
  identification text not null check (length(identification) between 3 and 20),
  name           text not null check (length(btrim(name)) between 2 and 120),
  email          text check (email is null or length(email) <= 200),
  phone          text check (phone is null or length(phone) <= 30),
  address        text check (address is null or length(address) <= 200),
  created_by     uuid,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint customers_restaurant_identification_key unique (restaurant_id, identification)
);

create index if not exists idx_customers_restaurant_name on public.customers (restaurant_id, lower(name));

drop trigger if exists customers_set_updated_at on public.customers;
create trigger customers_set_updated_at
  before update on public.customers
  for each row execute function public.set_updated_at();

alter table public.customers enable row level security;

drop policy if exists customers_select_managers on public.customers;
create policy customers_select_managers on public.customers
  for select to authenticated
  using (
    public.user_has_restaurant_role(restaurant_id, 'OWNER')
    or public.user_has_restaurant_role(restaurant_id, 'ADMIN')
  );

-- Altas y cambios solo por RPC.
revoke all on table public.customers from anon;
revoke insert, update, delete, truncate on table public.customers from authenticated;
grant select on table public.customers to authenticated;
grant all on table public.customers to service_role;

-- La cuenta ya tenía customer_id sin tabla a la que apuntar. `not valid`: no
-- revisa filas viejas (en Raíces están todas en null).
alter table public.bills
  drop constraint if exists bills_customer_id_fkey;
alter table public.bills
  add constraint bills_customer_id_fkey
  foreign key (customer_id) references public.customers(id) on delete set null not valid;

create index if not exists idx_bills_customer on public.bills (customer_id) where customer_id is not null;

-- 2. Clientes ---------------------------------------------------------------

create or replace function public.assert_customer_manager(p_restaurant_id uuid)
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
  if not (
    public.user_has_restaurant_role(p_restaurant_id, 'OWNER')
    or public.user_has_restaurant_role(p_restaurant_id, 'ADMIN')
  ) then
    raise exception 'No autorizado para gestionar clientes';
  end if;
end;
$$;

revoke all on function public.assert_customer_manager(uuid) from public, anon, authenticated;
grant execute on function public.assert_customer_manager(uuid) to service_role;

create or replace function public.customer_json(p_customer public.customers)
returns jsonb
language sql
immutable
set search_path to ''
as $$
  select jsonb_build_object(
    'id',             p_customer.id,
    'id_type',        p_customer.id_type,
    'identification', p_customer.identification,
    'name',           p_customer.name,
    'email',          p_customer.email,
    'phone',          p_customer.phone,
    'address',        p_customer.address,
    'created_at',     p_customer.created_at
  );
$$;

revoke all on function public.customer_json(public.customers) from public, anon, authenticated;
grant execute on function public.customer_json(public.customers) to service_role;

-- Alta (p_customer_id null) o edición. La app valida el dígito verificador
-- de la cédula y el RUC; aquí se revisa la forma y que no se repita.
create or replace function public.save_customer(
  p_restaurant_id  uuid,
  p_customer_id    uuid,
  p_id_type        text,
  p_identification text,
  p_name           text,
  p_email          text default null,
  p_phone          text default null,
  p_address        text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_row   public.customers%rowtype;
  v_ident text := upper(regexp_replace(coalesce(p_identification, ''), '[\s.-]', '', 'g'));
  v_name  text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_addr  text := nullif(btrim(regexp_replace(coalesce(p_address, ''), '\s+', ' ', 'g')), '');
begin
  perform public.assert_customer_manager(p_restaurant_id);

  if p_id_type is null or p_id_type not in ('CEDULA', 'RUC', 'PASAPORTE') then
    raise exception 'Tipo de identificación inválido';
  end if;
  if p_id_type = 'CEDULA' and v_ident !~ '^[0-9]{10}$' then
    raise exception 'La cédula tiene 10 números';
  end if;
  if p_id_type = 'RUC' and v_ident !~ '^[0-9]{13}$' then
    raise exception 'El RUC tiene 13 números';
  end if;
  if p_id_type = 'PASAPORTE' and v_ident !~ '^[A-Z0-9]{3,20}$' then
    raise exception 'El pasaporte tiene entre 3 y 20 letras o números';
  end if;
  if v_ident in ('9999999999', '9999999999999') then
    raise exception 'Ese número es de consumidor final: no hace falta crear el cliente';
  end if;
  if length(v_name) < 2 or length(v_name) > 120 then
    raise exception 'Escribe el nombre del cliente';
  end if;
  if v_email is not null and (length(v_email) > 200 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'Revisa el correo';
  end if;
  if v_phone is not null and (length(v_phone) > 30 or v_phone !~ '^[0-9+() -]{6,30}$') then
    raise exception 'Revisa el teléfono';
  end if;
  if v_addr is not null and length(v_addr) > 200 then
    raise exception 'La dirección admite hasta 200 caracteres';
  end if;

  if exists (
    select 1 from public.customers c
    where c.restaurant_id = p_restaurant_id
      and c.identification = v_ident
      and (p_customer_id is null or c.id <> p_customer_id)
  ) then
    raise exception 'Ya hay un cliente con el número %', v_ident;
  end if;

  if p_customer_id is null then
    insert into public.customers (restaurant_id, id_type, identification, name, email, phone, address, created_by)
    values (p_restaurant_id, p_id_type, v_ident, v_name, v_email, v_phone, v_addr, auth.uid())
    returning * into v_row;
  else
    update public.customers
    set id_type = p_id_type,
        identification = v_ident,
        name = v_name,
        email = v_email,
        phone = v_phone,
        address = v_addr
    where id = p_customer_id
      and restaurant_id = p_restaurant_id
    returning * into v_row;

    if not found then
      raise exception 'Cliente no encontrado';
    end if;
  end if;

  insert into public.audit_logs (restaurant_id, user_id, action, entity_type, entity_id, metadata)
  values (
    p_restaurant_id, auth.uid(),
    case when p_customer_id is null then 'CREATE' else 'UPDATE' end::public.audit_action,
    'CUSTOMER', v_row.id,
    jsonb_build_object('identification', v_row.identification, 'name', v_row.name)
  );

  return public.customer_json(v_row);
end;
$$;

revoke all on function public.save_customer(uuid, uuid, text, text, text, text, text, text) from public, anon;
grant execute on function public.save_customer(uuid, uuid, text, text, text, text, text, text) to authenticated, service_role;

-- Lista con lo que consumió cada uno. Con p_search busca por nombre o por el
-- comienzo del número (cédula, RUC, pasaporte).
create or replace function public.list_customers(
  p_restaurant_id uuid,
  p_search        text default null,
  p_limit         integer default 300
)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_term  text := nullif(btrim(coalesce(p_search, '')), '');
  v_digit text;
  v_limit integer := least(greatest(coalesce(p_limit, 300), 1), 1000);
begin
  perform public.assert_customer_manager(p_restaurant_id);
  v_digit := upper(regexp_replace(coalesce(v_term, ''), '[\s.-]', '', 'g'));

  return coalesce((
    select jsonb_agg(x.j order by x.last_visit desc nulls last, x.name)
    from (
      select
        c.name,
        max(coalesce(b.paid_at, b.closed_at)) as last_visit,
        public.customer_json(c) || jsonb_build_object(
          'visits',      count(b.id),
          'total_spent', coalesce(sum(b.total), 0),
          'last_visit',  max(coalesce(b.paid_at, b.closed_at))
        ) as j
      from public.customers c
      left join public.bills b
        on b.customer_id = c.id
       and b.status in ('PAID', 'CLOSED')
      where c.restaurant_id = p_restaurant_id
        and (
          v_term is null
          or c.name ilike '%' || v_term || '%'
          or (v_digit <> '' and c.identification like v_digit || '%')
        )
      group by c.id
      order by max(coalesce(b.paid_at, b.closed_at)) desc nulls last, c.name
      limit v_limit
    ) x
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.list_customers(uuid, text, integer) from public, anon;
grant execute on function public.list_customers(uuid, text, integer) to authenticated, service_role;

-- Ficha con sus últimas cuentas.
create or replace function public.get_customer(p_customer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_row public.customers%rowtype;
begin
  select * into v_row from public.customers where id = p_customer_id;
  if not found then
    raise exception 'Cliente no encontrado';
  end if;
  perform public.assert_customer_manager(v_row.restaurant_id);

  return public.customer_json(v_row) || jsonb_build_object(
    'bills', coalesce((
      select jsonb_agg(x.j order by x.at desc)
      from (
        select
          coalesce(b.paid_at, b.closed_at) as at,
          jsonb_build_object(
            'id',          b.id,
            'bill_number', b.bill_number,
            'total',       b.total,
            'at',          coalesce(b.paid_at, b.closed_at),
            'place_label', public.session_place_label(b.table_session_id)
          ) as j
        from public.bills b
        where b.customer_id = v_row.id
          and b.status in ('PAID', 'CLOSED')
        order by coalesce(b.paid_at, b.closed_at) desc
        limit 50
      ) x
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.get_customer(uuid) from public, anon;
grant execute on function public.get_customer(uuid) to authenticated, service_role;

-- 3. Cliente en la cuenta ---------------------------------------------------

create or replace function public.set_bill_customer(p_bill_id uuid, p_customer_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_bill     public.bills%rowtype;
  v_customer public.customers%rowtype;
begin
  select * into v_bill from public.bills where id = p_bill_id for update;
  if not found then
    raise exception 'Cuenta no encontrada';
  end if;
  perform public.assert_customer_manager(v_bill.restaurant_id);

  if v_bill.status = 'VOID' then
    raise exception 'La cuenta está anulada';
  end if;

  if p_customer_id is null then
    update public.bills
    set customer_id = null, customer_name = null, customer_tax_id = null, customer_email = null
    where id = p_bill_id;
  else
    select * into v_customer
    from public.customers
    where id = p_customer_id
      and restaurant_id = v_bill.restaurant_id;
    if not found then
      raise exception 'Cliente no encontrado';
    end if;

    update public.bills
    set customer_id = v_customer.id,
        customer_name = v_customer.name,
        customer_tax_id = v_customer.identification,
        customer_email = v_customer.email
    where id = p_bill_id;
  end if;

  insert into public.audit_logs (restaurant_id, user_id, action, entity_type, entity_id, metadata)
  values (
    v_bill.restaurant_id, auth.uid(), 'UPDATE', 'BILL', v_bill.id,
    jsonb_build_object('action', 'SET_BILL_CUSTOMER', 'customer_id', p_customer_id)
  );

  return public.bill_json(p_bill_id);
end;
$$;

revoke all on function public.set_bill_customer(uuid, uuid) from public, anon;
grant execute on function public.set_bill_customer(uuid, uuid) to authenticated, service_role;

-- 4. bill_json con el cliente ----------------------------------------------
-- La función grande queda como bill_json_core; las RPC que llaman a
-- public.bill_json reciben lo mismo más `customer`.

do $$
begin
  if not exists (
    select 1 from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = 'bill_json_core'
  ) then
    alter function public.bill_json(uuid) rename to bill_json_core;
  end if;
end;
$$;

create or replace function public.bill_json(p_bill_id uuid)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  select public.bill_json_core(p_bill_id) || jsonb_build_object(
    'customer',
    case when b.customer_name is null then null
    else jsonb_build_object(
      'id',      b.customer_id,
      'name',    b.customer_name,
      'tax_id',  b.customer_tax_id,
      'email',   b.customer_email
    ) end
  )
  from public.bills b
  where b.id = p_bill_id;
$$;

revoke all on function public.bill_json_core(uuid) from public, anon, authenticated;
grant execute on function public.bill_json_core(uuid) to service_role;
revoke all on function public.bill_json(uuid) from public, anon, authenticated;
grant execute on function public.bill_json(uuid) to service_role;

-- 5. "A nombre de" en la mesa -----------------------------------------------

create or replace function public.set_table_customer_name(p_table_id uuid, p_name text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_table   public.tables%rowtype;
  v_session public.table_sessions%rowtype;
  v_name    text := nullif(left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 40), '');
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  -- Mismo candado que create_staff_order y add_ticket: no se crean dos sesiones.
  select * into v_table
  from public.tables
  where id = p_table_id
    and status <> 'INACTIVE'
    and kind = 'TABLE'
  for update;
  if not found then
    raise exception 'Mesa no encontrada o inactiva';
  end if;

  if not (
    public.user_has_restaurant_role(v_table.restaurant_id, 'OWNER')
    or public.user_has_restaurant_role(v_table.restaurant_id, 'ADMIN')
    or public.user_has_restaurant_role(v_table.restaurant_id, 'WAITER')
  ) then
    raise exception 'No autorizado para atender mesas';
  end if;

  if v_name is null then
    update public.table_sessions
    set customer_label = null
    where table_id = v_table.id
      and status = 'ACTIVE'
      and table_kind = 'TABLE'
    returning * into v_session;
    return jsonb_build_object('session_id', v_session.id, 'customer_label', null);
  end if;

  v_session := public.find_or_create_active_table_session(v_table.id, v_table.restaurant_id);

  update public.table_sessions
  set customer_label = v_name
  where id = v_session.id;

  return jsonb_build_object('session_id', v_session.id, 'customer_label', v_name);
end;
$$;

revoke all on function public.set_table_customer_name(uuid, text) from public, anon;
grant execute on function public.set_table_customer_name(uuid, text) to authenticated, service_role;

-- 6. Notas de venta del periodo ---------------------------------------------

create or replace function public.list_sales_notes(p_restaurant_id uuid, p_days integer default 1)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_to    date;
  v_from  date;
  v_start timestamptz;
  v_end   timestamptz;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;
  if not (
    public.user_has_restaurant_role(p_restaurant_id, 'OWNER')
    or public.user_has_restaurant_role(p_restaurant_id, 'ADMIN')
  ) then
    raise exception 'No autorizado';
  end if;
  if p_days not in (1, 7, 30) then
    raise exception 'Periodo no válido';
  end if;

  v_to := public.business_today(p_restaurant_id);
  v_from := v_to - (p_days - 1);
  select start_at, end_at into v_start, v_end
  from public.business_day_bounds(p_restaurant_id, v_from, v_to);

  return coalesce((
    select jsonb_agg(x.j order by x.at desc)
    from (
      select
        coalesce(b.paid_at, b.closed_at) as at,
        jsonb_build_object(
          'id',             b.id,
          'bill_number',    b.bill_number,
          'status',         b.status,
          'at',             coalesce(b.paid_at, b.closed_at),
          'place_label',    public.session_place_label(b.table_session_id),
          'customer_name',  b.customer_name,
          'customer_tax_id', b.customer_tax_id,
          'total',          b.total,
          'discount_total', b.discount_total,
          'tip_total',      b.tip_total,
          'methods', coalesce((
            select jsonb_agg(distinct p.method)
            from public.payments p
            where p.bill_id = b.id
              and p.status = 'COMPLETED'
          ), '[]'::jsonb)
        ) as j
      from public.bills b
      where b.restaurant_id = p_restaurant_id
        and b.status in ('PAID', 'CLOSED')
        and coalesce(b.paid_at, b.closed_at) >= v_start
        and coalesce(b.paid_at, b.closed_at) < v_end
      order by coalesce(b.paid_at, b.closed_at) desc
      limit 2000
    ) x
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.list_sales_notes(uuid, integer) from public, anon;
grant execute on function public.list_sales_notes(uuid, integer) to authenticated, service_role;
