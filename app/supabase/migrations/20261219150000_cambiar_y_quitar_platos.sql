-- Cambiar un plato ya enviado por otro, o quitarlo, en un solo paso.
--
-- cancel_order_item no bastaba: no deja quitar el único plato del pedido, no
-- permite quitar 1 de 2 y no le avisa a cocina, que trabaja con papel.
--
-- El aviso es una comanda más del mismo pedido: lleva lo nuevo (o nada) y la
-- nota "YA NO PREPARAR: …". Así sale sola por la impresora y se ve en cocina
-- por los mismos caminos que cualquier comanda.
--
-- Y agregar productos a una mesa sin mandarlos a cocina (una cola, un agua).
--
-- Expand: funciones nuevas; la app que ya está en producción no cambia.

begin;

create function public.change_order_item(
  p_order_item_id  uuid,
  p_request_id     uuid,
  p_quantity       integer default null,  -- cuántas unidades salen; null = todas
  p_new_item       jsonb   default null,  -- plato que entra; null = solo quitar
  p_reason         text    default null,
  p_notify_kitchen boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_reason     text := nullif(btrim(coalesce(p_reason, '')), '');
  v_order_id   uuid;
  v_table_id   uuid;
  v_order      public.orders%rowtype;
  v_notice     public.orders%rowtype;  -- pedido que recibe el aviso a cocina
  v_item       public.order_items%rowtype;
  v_bill_id    uuid;
  v_prev       jsonb;
  v_out        integer;
  v_left       integer;
  v_left_disc  numeric(10,2);
  v_left_sub   numeric(10,2) := 0;
  v_left_id    uuid;
  v_built      jsonb;
  v_new_sub    numeric(10,2) := 0;
  v_new_name   text;
  v_ticket_id  uuid;
  v_number     integer;
  v_last_item  boolean;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;
  if p_request_id is null then
    raise exception 'Falta la clave de idempotencia';
  end if;

  select oi.order_id, o.table_id into v_order_id, v_table_id
  from public.order_items oi join public.orders o on o.id = oi.order_id
  where oi.id = p_order_item_id;
  if v_order_id is null then
    raise exception 'Producto no encontrado';
  end if;

  -- Orden de candados: mesa -> pedido -> línea (igual que cancel_order_item).
  perform 1 from public.tables where id = v_table_id for update;
  select * into v_order from public.orders where id = v_order_id for update;

  if not (
    public.user_has_restaurant_role(v_order.restaurant_id, 'OWNER')
    or public.user_has_restaurant_role(v_order.restaurant_id, 'ADMIN')
    or public.user_has_restaurant_role(v_order.restaurant_id, 'WAITER')
  ) then
    raise exception 'No autorizado para cambiar productos';
  end if;

  -- Reintento del mismo envío (wifi): ya se hizo, se devuelve lo mismo.
  select a.metadata -> 'result' into v_prev
  from public.audit_logs a
  where a.entity_id = p_order_item_id
    and a.restaurant_id = v_order.restaurant_id
    and a.metadata ->> 'request_id' = p_request_id::text
  limit 1;
  if v_prev is not null then
    return v_prev || jsonb_build_object('replayed', true);
  end if;

  if p_new_item is not null and jsonb_typeof(p_new_item) <> 'object' then
    raise exception 'Producto inválido en el pedido';
  end if;
  if p_new_item is null and (v_reason is null or length(v_reason) < 3) then
    raise exception 'Escribe el motivo (mínimo 3 caracteres)';
  end if;
  if length(v_reason) > 200 then
    raise exception 'El motivo admite hasta 200 caracteres';
  end if;

  select * into v_item from public.order_items where id = p_order_item_id for update;
  if v_item.cancelled then
    raise exception 'Ese producto ya se había quitado';
  end if;
  if v_order.cancelled or v_order.status in ('REJECTED', 'CANCELLED') then
    raise exception 'El pedido está cancelado';
  end if;
  if v_order.status = 'PENDING' then
    raise exception 'Acepta primero el pedido del cliente';
  end if;

  v_out := coalesce(p_quantity, v_item.quantity);
  if v_out < 1 or v_out > v_item.quantity then
    raise exception 'La cantidad debe estar entre 1 y %', v_item.quantity;
  end if;
  v_left := v_item.quantity - v_out;

  select id into v_bill_id from public.bills
  where table_session_id = v_order.table_session_id and status in ('OPEN', 'PAID', 'CLOSED');
  if exists (select 1 from public.bills where id = v_bill_id and status in ('PAID', 'CLOSED')) then
    raise exception 'La cuenta ya fue cobrada: no se puede cambiar productos';
  end if;
  if exists (select 1 from public.bill_discounts
             where order_item_id = v_item.id and removed_at is null) then
    raise exception 'El producto tiene un descuento activo: quítalo primero';
  end if;
  if exists (select 1 from public.payment_items pi join public.payments p on p.id = pi.payment_id
             where pi.order_item_id = v_item.id and p.status = 'COMPLETED') then
    raise exception 'Alguien ya pagó este producto: anula ese pago primero';
  end if;

  -- Si el pedido se queda sin platos, se cancela; la mesa necesita otro pedido
  -- vivo, o quedaría abierta y vacía.
  v_last_item := p_new_item is null and v_left = 0 and not exists (
    select 1 from public.order_items
    where order_id = v_order.id and not cancelled and id <> v_item.id);
  v_notice := v_order;
  if v_last_item then
    select * into v_notice from public.orders o
    where o.table_session_id = v_order.table_session_id and o.id <> v_order.id
      and not o.cancelled and o.status not in ('PENDING', 'REJECTED', 'CANCELLED')
    order by o.created_at desc limit 1
    for update;
    if not found then
      raise exception 'Es el único producto de la cuenta: usa «Cambiar», o cancela el pedido completo';
    end if;
  end if;

  if p_new_item is not null then
    v_built    := public.build_order_lines(v_order.restaurant_id, jsonb_build_array(p_new_item),
                                           public.session_price_channel(v_order.table_session_id));
    v_new_sub  := (v_built ->> 'subtotal')::numeric;
    v_new_name := (v_built #>> '{lines,0,quantity}') || ' x ' || (v_built #>> '{lines,0,product_name}');
  end if;

  -- 1. La línea queda cancelada solo con lo que sale y, si quedan unidades,
  --    siguen en una línea nueva: el inventario devuelve todo lo que bajó la
  --    línea cancelada y descuenta la nueva.
  if v_left = 0 then
    update public.order_items set cancelled = true where id = v_item.id;
  else
    v_left_disc := public.promo_line_discount(v_item.variant_price, v_left, v_item.promotions);
    v_left_sub  := v_item.unit_price * v_left - v_left_disc;
    update public.order_items
    set cancelled = true, quantity = v_out, subtotal = v_item.subtotal - v_left_sub,
        promo_discount = greatest(v_item.promo_discount - v_left_disc, 0)
    where id = v_item.id;
    insert into public.order_items (
      order_id, ticket_id, product_id, product_name, quantity, unit_price, subtotal, notes, created_at,
      variant_id, variant_name, variant_price, promo_discount, promotions)
    values (
      v_item.order_id, v_item.ticket_id, v_item.product_id, v_item.product_name, v_left, v_item.unit_price,
      v_left_sub, v_item.notes, v_item.created_at,
      v_item.variant_id, v_item.variant_name, v_item.variant_price, v_left_disc, v_item.promotions)
    returning id into v_left_id;
    insert into public.order_item_options (order_item_id, option_name, value_name, price_modifier, modifier_option_id, qty)
    select v_left_id, option_name, value_name, price_modifier, modifier_option_id, qty
    from public.order_item_options where order_item_id = v_item.id;
  end if;

  -- 2. Comanda de aviso (o, sin aviso, lo nuevo entra en la misma comanda).
  if p_notify_kitchen then
    select coalesce(max(number), 0) + 1 into v_number from public.tickets where order_id = v_notice.id;
    insert into public.tickets (order_id, number, created_by, notes)
    values (v_notice.id, v_number, auth.uid(),
      left('YA NO PREPARAR: ' || v_out || ' x ' || v_item.product_name
           || coalesce(' · ' || nullif(v_item.variant_name, ''), ''), 200))
    returning id into v_ticket_id;
  end if;
  if v_built is not null then
    perform public.insert_order_lines(v_order.id, coalesce(v_ticket_id, v_item.ticket_id), v_built -> 'lines');
  end if;

  -- Una comanda que se quedó sin platos no sigue pendiente en cocina.
  update public.tickets t
  set kitchen_status = 'completed', completed_at = now(), is_new = false
  where t.id = v_item.ticket_id and t.kitchen_status = 'pending'
    and not exists (select 1 from public.order_items oi where oi.ticket_id = t.id and not oi.cancelled);

  -- 3. Totales del pedido (el trigger recalcula la cuenta viva).
  if v_last_item then
    update public.tickets set kitchen_status = 'completed', completed_at = now(), is_new = false
    where order_id = v_order.id and kitchen_status = 'pending';
    update public.orders
    set status = 'CANCELLED', cancelled = true, cancel_reason = v_reason, cancelled_by = auth.uid()
    where id = v_order.id;
  else
    update public.orders
    set subtotal = subtotal - v_item.subtotal + v_left_sub + v_new_sub,
        total    = total    - v_item.subtotal + v_left_sub + v_new_sub
    where id = v_order.id;
  end if;

  -- Con aviso, el pedido que lo lleva vuelve a estar en cocina.
  if p_notify_kitchen and v_notice.status <> 'PREPARING' then
    update public.orders
    set status = 'PREPARING', preparing_at = now(), ready_at = null, delivered_at = null
    where id = v_notice.id;
  end if;

  if v_bill_id is not null then
    perform public.lock_bill(v_bill_id);
    perform public.recompute_bill(v_bill_id);  -- error si dejaría saldo negativo
  end if;
  update public.table_sessions set last_activity_at = now() where id = v_order.table_session_id;

  v_prev := jsonb_build_object('order_id', v_notice.id, 'ticket_id', v_ticket_id, 'ticket_number', v_number,
    'removed_amount', v_item.subtotal - v_left_sub, 'added_amount', v_new_sub);

  insert into public.audit_logs (restaurant_id, user_id, action, entity_type, entity_id, metadata)
  values (v_order.restaurant_id, auth.uid(), 'UPDATE', 'ORDER_ITEM', v_item.id,
          jsonb_build_object('action', 'CANCEL_ORDER_ITEM', 'security_event', true,
            'order_id', v_order.id, 'ticket_id', v_item.ticket_id, 'product_name', v_item.product_name,
            'quantity', v_out, 'amount', v_item.subtotal - v_left_sub,
            'reason', coalesce(v_reason, 'Cambio por ' || v_new_name), 'replaced_by', v_new_name,
            'replaced_amount', v_new_sub, 'request_id', p_request_id, 'result', v_prev));

  return v_prev || jsonb_build_object('replayed', false);
end;
$function$;

alter function public.change_order_item(uuid, uuid, integer, jsonb, text, boolean) owner to postgres;
revoke all on function public.change_order_item(uuid, uuid, integer, jsonb, text, boolean) from public, anon;
grant execute on function public.change_order_item(uuid, uuid, integer, jsonb, text, boolean) to authenticated, service_role;

-- Agregar a la mesa algo que ya se entregó: pasa por add_ticket (mismos precios,
-- permisos y candados) y la comanda nace completada, en la misma transacción,
-- así que ni se ve en cocina ni sale por la impresora.
create function public.add_ticket_delivered(
  p_order_id   uuid,
  p_items      jsonb,
  p_request_id uuid,
  p_table_id   uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_table_id uuid := p_table_id;
  v_before   public.orders%rowtype;
  v_res      jsonb;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  -- Orden de candados: mesa -> pedido (igual que add_ticket).
  if p_order_id is not null then
    select table_id into v_table_id from public.orders where id = p_order_id;
    perform 1 from public.tables where id = v_table_id for update;
    select * into v_before from public.orders where id = p_order_id for update;
  end if;

  v_res := public.add_ticket(
    p_order_id => p_order_id, p_items => p_items, p_request_id => p_request_id, p_table_id => p_table_id);
  if (v_res ->> 'replayed')::boolean then
    return v_res;
  end if;

  update public.tickets
  set kitchen_status = 'completed', completed_at = now(), is_new = false
  where id = (v_res ->> 'ticket_id')::uuid;

  -- add_ticket dejó el pedido "en preparación"; vuelve a como estaba.
  if v_before.id is null then
    update public.orders
    set status = 'DELIVERED', delivered_at = now()
    where id = (v_res ->> 'order_id')::uuid;
  elsif v_before.status <> 'PREPARING' then
    update public.orders
    set status = v_before.status, preparing_at = v_before.preparing_at,
        ready_at = v_before.ready_at, delivered_at = v_before.delivered_at
    where id = v_before.id;
  end if;

  return v_res;
end;
$function$;

alter function public.add_ticket_delivered(uuid, jsonb, uuid, uuid) owner to postgres;
revoke all on function public.add_ticket_delivered(uuid, jsonb, uuid, uuid) from public, anon;
grant execute on function public.add_ticket_delivered(uuid, jsonb, uuid, uuid) to authenticated, service_role;

commit;

notify pgrst, 'reload schema';
