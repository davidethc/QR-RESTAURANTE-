-- Nota general por comanda en las mesas, y pagos a nombre de cada persona
-- (cuentas separadas con su propia nota de venta).
--
-- Expand: la app que ya está en producción sigue funcionando igual. Los
-- parámetros y las columnas nuevas son opcionales.

begin;

-- 1. Nota general de la comanda ("todo sin lechuga") ------------------------

alter table public.tickets add column if not exists notes text;
alter table public.tickets drop constraint if exists tickets_notes_check;
alter table public.tickets add constraint tickets_notes_check
  check (notes is null or length(notes) between 1 and 200);

-- Se reemplaza en vez de sobrecargar: con dos versiones, PostgREST no sabría
-- cuál llamar cuando no llega p_notes.
drop function if exists public.add_ticket(uuid, jsonb, uuid, uuid);
drop function if exists public.add_ticket(uuid, jsonb, uuid, uuid, text);

create function public.add_ticket(p_order_id uuid, p_items jsonb, p_request_id uuid DEFAULT NULL::uuid, p_table_id uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_table_id uuid;
  v_table    public.tables%rowtype;
  v_order    public.orders%rowtype;
  v_session  public.table_sessions%rowtype;
  v_ticket   public.tickets%rowtype;
  v_exist_o  public.orders%rowtype;
  v_built    jsonb;
  v_subtotal numeric(10,2);
  v_number   integer;
  v_notes    text := nullif(btrim(regexp_replace(coalesce(p_notes, ''), '\s+', ' ', 'g')), '');
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  if p_order_id is not null then
    select table_id into v_table_id from public.orders where id = p_order_id;
  else
    v_table_id := p_table_id;
  end if;
  if v_table_id is null then
    raise exception 'Pedido o mesa no encontrados';
  end if;

  -- Orden de candados: mesa -> pedido.
  select * into v_table from public.tables where id = v_table_id for update;
  if not found or v_table.kind <> 'TABLE' or v_table.status = 'INACTIVE' then
    raise exception 'Mesa no encontrada o inactiva';
  end if;

  if not (
    public.user_has_restaurant_role(v_table.restaurant_id, 'OWNER')
    or public.user_has_restaurant_role(v_table.restaurant_id, 'ADMIN')
    or public.user_has_restaurant_role(v_table.restaurant_id, 'WAITER')
    or public.can_handle_cash(v_table.restaurant_id)
  ) then
    raise exception 'No autorizado para tomar pedidos';
  end if;

  if p_order_id is not null then
    select * into v_order from public.orders where id = p_order_id for update;
    if not found or v_order.table_id is distinct from v_table.id then
      raise exception 'Pedido no encontrado';
    end if;
  end if;

  -- Idempotencia: mismo request_id => misma comanda (si es de este contexto).
  if p_request_id is not null then
    select * into v_ticket from public.tickets where client_request_id = p_request_id;
    if found then
      select * into v_exist_o from public.orders where id = v_ticket.order_id;
      if v_exist_o.restaurant_id <> v_table.restaurant_id
         or v_exist_o.table_id is distinct from v_table.id
         or (p_order_id is not null and v_exist_o.id <> p_order_id) then
        raise exception 'La clave de idempotencia ya se usó en otro pedido';
      end if;
      return jsonb_build_object('order_id', v_exist_o.id, 'ticket_id', v_ticket.id,
        'ticket_number', v_ticket.number, 'folio', v_exist_o.folio,
        'short_code', v_exist_o.short_code, 'replayed', true);
    end if;
  end if;

  if length(v_notes) > 200 then
    raise exception 'La nota de la comanda admite hasta 200 caracteres';
  end if;

  -- Precios y límites del servidor (1-50 líneas, cantidad 1-99, notas <= 200).
  v_built := public.build_order_lines(v_table.restaurant_id, p_items, 'pos.tables');  -- M13
  v_subtotal := (v_built ->> 'subtotal')::numeric;

  if p_order_id is null then
    -- Primer "Guardar" de la mesa: nace el pedido (folio y código por trigger).
    v_session := public.find_or_create_active_table_session(v_table.id, v_table.restaurant_id);
    if exists (select 1 from public.orders o
               where o.table_session_id = v_session.id
                 and o.status not in ('REJECTED', 'CANCELLED')) then
      raise exception 'La mesa ya tiene un pedido: agrega la comanda a ese pedido';
    end if;

    insert into public.orders (restaurant_id, table_id, table_session_id, status, subtotal, total,
                               accepted_by, accepted_at, preparing_at)
    values (v_table.restaurant_id, v_table.id, v_session.id, 'PREPARING', v_subtotal, v_subtotal,
            auth.uid(), now(), now())
    returning * into v_order;
  else
    if v_order.cancelled or v_order.status in ('REJECTED', 'CANCELLED') then
      raise exception 'El pedido está cancelado';
    end if;
    if v_order.status = 'PENDING' then
      raise exception 'Acepta primero el pedido del cliente';
    end if;
    if v_order.table_session_id is null
       or not exists (select 1 from public.table_sessions s
                      where s.id = v_order.table_session_id and s.status = 'ACTIVE') then
      raise exception 'La mesa ya fue cerrada';
    end if;
    if exists (select 1 from public.bills b
               where b.table_session_id = v_order.table_session_id and b.status in ('PAID', 'CLOSED')) then
      raise exception 'La cuenta ya fue cobrada: no se puede agregar productos';
    end if;
    if exists (select 1 from public.waiter_calls w
               where w.table_id = v_table.id and w.type = 'BILL' and w.status in ('PENDING', 'ACCEPTED')) then
      raise exception 'La mesa pidió la cuenta. Reábrela para agregar productos.';
    end if;

    update public.orders
    set subtotal = subtotal + v_subtotal,
        total = total + v_subtotal,
        status = 'PREPARING',
        accepted_by = coalesce(accepted_by, auth.uid()),
        accepted_at = coalesce(accepted_at, now()),
        preparing_at = case when status = 'PREPARING' then preparing_at else now() end,
        ready_at = case when status = 'PREPARING' then ready_at else null end,
        delivered_at = case when status = 'PREPARING' then delivered_at else null end
    where id = v_order.id
    returning * into v_order;
  end if;

  select coalesce(max(number), 0) + 1 into v_number from public.tickets where order_id = v_order.id;

  insert into public.tickets (order_id, number, created_by, client_request_id, notes)
  values (v_order.id, v_number, auth.uid(), p_request_id, v_notes)
  returning * into v_ticket;

  perform public.insert_order_lines(v_order.id, v_ticket.id, v_built -> 'lines');

  update public.table_sessions set last_activity_at = now() where id = v_order.table_session_id;

  update public.waiter_calls
  set status = 'ATTENDED', handled_by = auth.uid(), handled_at = now()
  where table_id = v_table.id and type = 'WAITER' and status in ('PENDING', 'ACCEPTED');

  insert into public.audit_logs (restaurant_id, user_id, action, entity_type, entity_id, metadata)
  values (v_table.restaurant_id, auth.uid(), 'CREATE', 'TICKET', v_ticket.id,
          jsonb_build_object('order_id', v_order.id, 'ticket_number', v_number,
                             'folio', v_order.folio, 'subtotal', v_subtotal));

  return jsonb_build_object('order_id', v_order.id, 'ticket_id', v_ticket.id,
    'ticket_number', v_number, 'folio', v_order.folio, 'short_code', v_order.short_code,
    'replayed', false);
end;
$function$;

alter function public.add_ticket(uuid, jsonb, uuid, uuid, text) owner to postgres;
revoke all on function public.add_ticket(uuid, jsonb, uuid, uuid, text) from public, anon;
grant execute on function public.add_ticket(uuid, jsonb, uuid, uuid, text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_kitchen_tickets(p_restaurant_id uuid, p_status text DEFAULT 'pending'::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0, p_since timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_pending integer;
  v_total integer;
  v_r public.restaurants%rowtype;
  v_tickets jsonb;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  if not (
    public.user_has_restaurant_role(p_restaurant_id, 'OWNER')
    or public.user_has_restaurant_role(p_restaurant_id, 'ADMIN')
    or public.user_has_restaurant_role(p_restaurant_id, 'KITCHEN')
  ) then
    raise exception 'No autorizado para ver las comandas';
  end if;

  if p_status not in ('pending', 'completed') then
    raise exception 'Estado de comanda inválido';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 200 then
    raise exception 'El límite debe estar entre 1 y 200';
  end if;
  if p_offset is null or p_offset < 0 then
    raise exception 'Desplazamiento inválido';
  end if;

  select * into v_r from public.restaurants where id = p_restaurant_id;

  -- Contador: filas de tickets pendientes de pedidos vivos en cocina.
  select count(*) into v_pending
  from public.tickets t join public.orders o on o.id = t.order_id
  where o.restaurant_id = p_restaurant_id
    and t.kitchen_status = 'pending'
    and not o.cancelled
    and o.status in ('ACCEPTED', 'PREPARING');

  select count(*) into v_total
  from public.tickets t join public.orders o on o.id = t.order_id
  where o.restaurant_id = p_restaurant_id
    and not o.cancelled
    and (p_since is null or t.created_at >= p_since)
    and case when p_status = 'pending'
      then t.kitchen_status = 'pending' and o.status in ('ACCEPTED', 'PREPARING')
      else t.kitchen_status = 'completed' and o.status not in ('REJECTED', 'CANCELLED') end;

  select coalesce(jsonb_agg(x.j order by x.s1, x.s2), '[]'::jsonb) into v_tickets
  from (
    select
      case when p_status = 'pending' then extract(epoch from t.created_at)
           else -extract(epoch from t.completed_at) end as s1,
      t.number as s2,
      jsonb_build_object(
        'ticket_id', t.id,
        'number', t.number,
        'kitchen_status', t.kitchen_status,
        'is_new', t.is_new,
        'created_at', t.created_at,
        'completed_at', t.completed_at,
        'elapsed_seconds', greatest(0, floor(extract(epoch from (coalesce(t.completed_at, now()) - t.created_at)))::integer),
        'order_id', o.id,
        'folio', o.folio,
        'short_code', o.short_code,
        'service_type', o.service_type,
        'order_status', o.status,
        -- Counter orders (M06) keep the kitchen comment in general_comment.
        -- La nota de una mesa es de su comanda (tickets.notes).
        'order_notes', nullif(concat_ws(' · ',
          nullif(btrim(t.notes), ''),
          nullif(btrim(o.notes), ''),
          nullif(btrim(o.general_comment), '')), ''),
        'place_label', case
          when ts.id is null then 'Mesa ' || tb.number::text
          else public.place_label(ts.table_kind, tb.number, ts.counter_number, ts.customer_label) end,
        'table_number', case when tb.kind = 'TABLE' then tb.number end,
        -- orders.customer_name lo agrega M06; to_jsonb tolera que aún no exista.
        'customer_name', coalesce(
          nullif(btrim(to_jsonb(o) ->> 'customer_name'), ''),
          nullif(btrim(ts.customer_label), '')),
        'author_user_id', t.created_by,
        'author_name', pr.full_name,
        'source', case when t.created_by is null then 'digital_menu' else 'staff' end,
        'lines', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', oi.id,
            'quantity', oi.quantity,
            'product_name', oi.product_name,
            'variant_name', oi.variant_name,
            'notes', oi.notes,
            'options', coalesce((
              select jsonb_agg(jsonb_build_object(
                'group', oio.option_name, 'name', oio.value_name, 'qty', oio.qty)
                order by oio.created_at, oio.ctid)
              from public.order_item_options oio where oio.order_item_id = oi.id), '[]'::jsonb)
          ) order by oi.created_at, oi.ctid)
          from public.order_items oi
          where oi.ticket_id = t.id and not oi.cancelled), '[]'::jsonb)
      ) as j
    from public.tickets t
    join public.orders o on o.id = t.order_id
    join public.tables tb on tb.id = o.table_id
    left join public.table_sessions ts on ts.id = o.table_session_id
    left join public.profiles pr on pr.id = t.created_by
    where o.restaurant_id = p_restaurant_id
      and not o.cancelled
      and (p_since is null or t.created_at >= p_since)
      and case when p_status = 'pending'
        then t.kitchen_status = 'pending' and o.status in ('ACCEPTED', 'PREPARING')
        else t.kitchen_status = 'completed' and o.status not in ('REJECTED', 'CANCELLED') end
    order by 1, 2
    limit p_limit offset p_offset
  ) x;

  return jsonb_build_object(
    'pending_count', v_pending,
    'total', v_total,
    'kds_enabled', v_r.kds_enabled,
    'thresholds', jsonb_build_object('warn_minutes', v_r.kds_warn_minutes, 'alert_minutes', v_r.kds_alert_minutes),
    'tickets', v_tickets
  );
end;
$function$;

-- 2. A nombre de quién va cada pago -----------------------------------------

alter table public.payments
  add column if not exists payer_name text,
  add column if not exists payer_tax_id text;
alter table public.payments drop constraint if exists payments_payer_check;
alter table public.payments add constraint payments_payer_check
  check ((payer_name is null or length(payer_name) between 1 and 80)
     and (payer_tax_id is null or length(payer_tax_id) between 1 and 20));

-- Solo pone el nombre para la nota de venta: no toca montos, así que también
-- sirve con la cuenta ya cerrada.
create or replace function public.set_payment_payer(
  p_payment_ids uuid[],
  p_name text,
  p_tax_id text default null
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_restaurant_id uuid;
  v_bill_id uuid;
  v_found   integer;
  v_bills   integer;
  v_name    text := nullif(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), '');
  v_tax_id  text := nullif(btrim(coalesce(p_tax_id, '')), '');
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;
  if coalesce(cardinality(p_payment_ids), 0) not between 1 and 3 then
    raise exception 'Pago inválido';
  end if;
  if length(v_name) > 80 then
    raise exception 'El nombre admite hasta 80 letras';
  end if;
  if length(v_tax_id) > 20 then
    raise exception 'La cédula o RUC admite hasta 20 caracteres';
  end if;

  select count(*), count(distinct p.bill_id), min(p.bill_id::text)::uuid, min(p.restaurant_id::text)::uuid
  into v_found, v_bills, v_bill_id, v_restaurant_id
  from public.payments p
  where p.id = any (p_payment_ids) and p.status = 'COMPLETED';

  -- Mismo mensaje si no existe o es de otro restaurante: no revela cuál.
  if v_found <> cardinality(p_payment_ids) or v_bills <> 1
     or not public.can_handle_cash(v_restaurant_id) then
    raise exception 'Pago no encontrado';
  end if;

  update public.payments
  set payer_name = v_name, payer_tax_id = v_tax_id
  where id = any (p_payment_ids);

  insert into public.audit_logs (restaurant_id, user_id, action, entity_type, entity_id, metadata)
  values (v_restaurant_id, auth.uid(), 'UPDATE', 'BILL', v_bill_id,
          jsonb_build_object('action', 'SET_PAYMENT_PAYER', 'payment_ids', to_jsonb(p_payment_ids)));
end;
$function$;

alter function public.set_payment_payer(uuid[], text, text) owner to postgres;
revoke all on function public.set_payment_payer(uuid[], text, text) from public, anon;
grant execute on function public.set_payment_payer(uuid[], text, text) to authenticated, service_role;

notify pgrst, 'reload schema';

commit;
