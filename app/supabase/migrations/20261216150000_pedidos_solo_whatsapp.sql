-- Pedidos del cliente: solo "Llamar mesero" y WhatsApp.
--
-- Algunos locales no quieren que el cliente cargue pedidos en el sistema: en
-- la mesa solo llama al mesero (que toma el pedido) y, en la mesa o desde
-- afuera, puede armar su pedido y mandarlo por WhatsApp. Nada llega a cocina,
-- a aprobación ni a caja sin pasar por el personal.
--
-- Expand: columna nueva con default true (el comportamiento de hoy). La app
-- que está en producción no la lee y sigue igual.

alter table public.restaurants
  add column if not exists customer_orders_enabled boolean not null default true;

comment on column public.restaurants.customer_orders_enabled is
  'false = el cliente no crea pedidos (QR de mesa ni pedidos en línea): solo llama al mesero o pide por WhatsApp.';

-- 1. La regla vive en la base: con la opción apagada, ningún pedido del
--    cliente (QR de mesa = digital_menu, en línea = web) se puede crear,
--    venga de la pantalla que venga.
create or replace function public.trg_orders_customer_ordering_guard()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if new.source in ('digital_menu', 'web') and exists (
    select 1 from public.restaurants r
    where r.id = new.restaurant_id and not r.customer_orders_enabled
  ) then
    raise exception 'Este local toma los pedidos con el mesero. Toca «Llamar mesero» o envía tu pedido por WhatsApp.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.trg_orders_customer_ordering_guard() from public, anon, authenticated;

drop trigger if exists orders_customer_ordering_guard on public.orders;
create trigger orders_customer_ordering_guard
  before insert on public.orders
  for each row execute function public.trg_orders_customer_ordering_guard();

-- 2. Lectura pública (la carta no tiene sesión): solo este dato.
create or replace function public.public_customer_orders_enabled(p_slug text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select coalesce(
    (select r.customer_orders_enabled from public.restaurants r where r.slug = p_slug),
    true
  );
$$;

revoke all on function public.public_customer_orders_enabled(text) from public;
grant execute on function public.public_customer_orders_enabled(text) to anon, authenticated, service_role;

-- 3. Cambiarla: dueño o administrador, con registro.
create or replace function public.set_customer_orders_enabled(
  p_restaurant_id uuid,
  p_enabled boolean
)
returns boolean
language plpgsql
volatile
security definer
set search_path to ''
as $$
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;
  if p_restaurant_id is null or p_enabled is null or not (
    public.user_has_restaurant_role(p_restaurant_id, 'OWNER')
    or public.user_has_restaurant_role(p_restaurant_id, 'ADMIN')
  ) then
    raise exception 'Solo el dueño o un administrador configuran los pedidos por QR' using errcode = '42501';
  end if;

  update public.restaurants
  set customer_orders_enabled = p_enabled
  where id = p_restaurant_id;
  if not found then
    raise exception 'Restaurante no encontrado';
  end if;

  insert into public.audit_logs (restaurant_id, user_id, action, entity_type, entity_id, metadata)
  values (p_restaurant_id, auth.uid(), 'UPDATE', 'RESTAURANT', p_restaurant_id,
    jsonb_build_object('action', 'SET_CUSTOMER_ORDERS_ENABLED', 'customer_orders_enabled', p_enabled));

  return p_enabled;
end;
$$;

revoke all on function public.set_customer_orders_enabled(uuid, boolean) from public, anon;
grant execute on function public.set_customer_orders_enabled(uuid, boolean) to authenticated, service_role;
