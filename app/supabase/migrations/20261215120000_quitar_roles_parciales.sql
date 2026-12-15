-- Contract: quedan tres roles (administrador, mesero y cocina).
-- Retira MEMBERS_ADMIN, BRANCH_MANAGER y MENU_MANAGER, y también CASHIER:
-- la caja la hace el administrador.
-- Aplicar DESPUÉS de desplegar el código que ya no los ofrece ni los reconoce.
-- Los tres parciales nunca funcionaron completos (la RLS de catálogo,
-- restaurante, zonas y personal sigue exigiendo OWNER/ADMIN).
-- CASHIER se quita de los miembros pero sigue admitido por el CHECK y por las
-- funciones de caja: borrarlo de ahí es otro contract, con sus pruebas (m08).

-- 1) Datos: quitar esos roles (y las cajas asignadas) a cualquier miembro.
--    Si se queda sin roles, se recalculan desde la columna legacy `role`,
--    igual que el backfill de M00 (un cajero siempre tenía además otro rol).
alter table public.restaurant_members disable trigger restaurant_members_set_updated_at;

update public.restaurant_members
   set cash_register_ids = '{}',
       roles = coalesce(
         nullif(
           array(select r from unnest(roles) as r
                 where r not in ('MEMBERS_ADMIN', 'BRANCH_MANAGER', 'MENU_MANAGER', 'CASHIER')),
           '{}'::text[]),
         case role
           when 'OWNER'   then array['ADMIN']
           when 'ADMIN'   then array['ADMIN']
           when 'WAITER'  then array['WAITER']
           when 'KITCHEN' then array['KITCHEN']
         end)
 where roles && array['MEMBERS_ADMIN', 'BRANCH_MANAGER', 'MENU_MANAGER', 'CASHIER']::text[]
    or cardinality(cash_register_ids) > 0;

alter table public.restaurant_members enable trigger restaurant_members_set_updated_at;

-- 2) Catálogo de roles sin los parciales (CASHIER sale en el contract de caja).
alter table public.restaurant_members
  drop constraint restaurant_members_roles_catalog;

alter table public.restaurant_members
  add constraint restaurant_members_roles_catalog check (
    array_position(roles, null) is null
    and roles <@ array['ADMIN', 'CASHIER', 'WAITER', 'KITCHEN']::text[]
  );

-- 3) Helpers de permisos sin los roles retirados.
create or replace function public.can_manage_menu(p_restaurant_id uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select exists (
    select 1 from public.restaurant_members rm
    where rm.restaurant_id = p_restaurant_id
      and rm.user_id = auth.uid()
      and rm.status = 'ACTIVE'
      and (rm.role in ('OWNER', 'ADMIN') or rm.roles && array['ADMIN']::text[])
  );
$$;

revoke all on function public.can_manage_menu(uuid) from public, anon;
grant execute on function public.can_manage_menu(uuid) to authenticated, service_role;

create or replace function public.can_manage_digital_menu(p_restaurant_id uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select exists (
    select 1 from public.restaurant_members rm
    where rm.restaurant_id = p_restaurant_id
      and rm.user_id = auth.uid()
      and rm.status = 'ACTIVE'
      and (rm.role in ('OWNER', 'ADMIN') or rm.roles && array['ADMIN']::text[])
  );
$$;

revoke all on function public.can_manage_digital_menu(uuid) from public, anon;
grant execute on function public.can_manage_digital_menu(uuid) to authenticated, service_role;

-- 4) Disponibilidad: misma función que integracion_s1, sin MENU_MANAGER.
create or replace function public.set_item_availability(
  p_item_type text,
  p_item_id uuid,
  p_available boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_restaurant_id uuid;
  v_product_id uuid;
  v_group_id uuid;
  v_previous boolean;
begin
  if v_uid is null then
    raise exception 'Inicia sesión para cambiar la disponibilidad'
      using errcode = '42501';
  end if;

  if p_item_type is null or p_item_type not in ('variant', 'modifier_option')
     or p_item_id is null or p_available is null then
    raise exception 'Datos de disponibilidad inválidos' using errcode = '22023';
  end if;

  -- El restaurante sale del ítem, nunca del cliente.
  if p_item_type = 'variant' then
    select p.restaurant_id, p.id into v_restaurant_id, v_product_id
    from public.product_variants v
    join public.products p on p.id = v.product_id
    where v.id = p_item_id;
  else
    select g.restaurant_id, g.id into v_restaurant_id, v_group_id
    from public.modifier_options o
    join public.modifier_groups g on g.id = o.group_id
    where o.id = p_item_id;
  end if;

  if v_restaurant_id is null
     or not exists (
       select 1 from public.restaurant_members rm
       where rm.restaurant_id = v_restaurant_id
         and rm.user_id = v_uid
         and rm.status = 'ACTIVE'
         and (
           rm.role::text in ('OWNER', 'ADMIN', 'WAITER', 'KITCHEN', 'CASHIER')
           or rm.roles && array['ADMIN', 'WAITER', 'KITCHEN', 'CASHIER']::text[]
         )
     ) then
    raise exception 'El ítem no existe o no puedes cambiar su disponibilidad'
      using errcode = '42501';
  end if;

  select a.available into v_previous
  from public.availability a
  where a.restaurant_id = v_restaurant_id
    and a.item_type = p_item_type
    and a.item_id = p_item_id
  for update;

  insert into public.availability
    (restaurant_id, item_type, item_id, product_id, group_id, available)
  values
    (v_restaurant_id, p_item_type, p_item_id, v_product_id, v_group_id, p_available)
  on conflict (restaurant_id, item_type, item_id)
  do update set available = excluded.available;

  insert into public.audit_logs (restaurant_id, user_id, action, entity_type, entity_id, metadata)
  values (
    v_restaurant_id, v_uid, 'UPDATE'::public.audit_action,
    'availability', p_item_id,
    jsonb_build_object(
      'item_type', p_item_type,
      'available', p_available,
      'previous', coalesce(v_previous, true)
    )
  );
end;
$$;

revoke all on function public.set_item_availability(text, uuid, boolean) from public;
revoke execute on function public.set_item_availability(text, uuid, boolean) from anon;
grant execute on function public.set_item_availability(text, uuid, boolean) to authenticated, service_role;
