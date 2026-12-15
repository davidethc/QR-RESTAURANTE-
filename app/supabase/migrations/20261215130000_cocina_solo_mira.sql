-- Cocina solo mira y el mesero solo envía: marcar una comanda lista (o
-- devolverla a cocina) queda para el dueño y el administrador, que hace la
-- caja. complete_ticket y return_ticket_to_preparation pasan por
-- kds_lock_ticket, así que basta con cambiar a quién deja pasar: sale KITCHEN.
-- Aplicar DESPUÉS de desplegar el código (cocina ya no muestra el botón).
create or replace function public.kds_lock_ticket(p_ticket_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_restaurant_id uuid;
  v_order_id uuid;
  v_ticket public.tickets%rowtype;
  v_status public.order_status;
  v_cancelled boolean;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  select o.restaurant_id, o.id into v_restaurant_id, v_order_id
  from public.tickets t join public.orders o on o.id = t.order_id
  where t.id = p_ticket_id;

  -- Rol antes que existencia: a quien no puede marcarla no se le dice nada.
  if v_restaurant_id is null or not exists (
    select 1 from public.restaurant_members rm
    where rm.restaurant_id = v_restaurant_id
      and rm.user_id = auth.uid()
      and rm.status = 'ACTIVE'
      and (rm.role in ('OWNER', 'ADMIN')
           or rm.roles && array['ADMIN']::text[])
  ) then
    raise exception 'Comanda no encontrada o sin permiso';
  end if;

  select status, cancelled into v_status, v_cancelled
  from public.orders where id = v_order_id for share;
  select * into v_ticket from public.tickets where id = p_ticket_id for update;

  return jsonb_build_object('restaurant_id', v_restaurant_id, 'order_id', v_order_id,
    'kitchen_status', v_ticket.kitchen_status, 'number', v_ticket.number,
    'order_status', v_status, 'order_cancelled', v_cancelled);
end;
$$;

revoke all on function public.kds_lock_ticket(uuid) from public, anon, authenticated;
