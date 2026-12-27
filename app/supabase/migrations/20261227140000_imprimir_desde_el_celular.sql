-- ---------------------------------------------------------------------------
-- Imprimir una comanda desde el celular del administrador · EXPAND.
--
-- El celular pide la comanda por el canal privado `print:<restaurant_id>` y la
-- computadora de la impresora contesta por el mismo canal. El mensaje solo
-- lleva identificadores: la computadora lee la comanda con su propia sesión y
-- la RLS de siempre.
--
-- Solo OWNER y ADMIN activos de ese restaurante leen y escriben en su canal.
-- No cambia nada de la app actual: hasta que se despliegue el código, nadie
-- usa el canal.
--
-- realtime.messages es de supabase_realtime_admin: en un Supabase propio se
-- aplica como supabase_admin y con `psql --single-transaction`: crear una
-- política bloquea la tabla y los pedidos también escriben en ella, así que el
-- lock_timeout de abajo tiene que valer (fuera de una transacción no hace nada).
--
-- Rollback: drop policy "print_channel_read_by_manager" on realtime.messages;
--           drop policy "print_channel_write_by_manager" on realtime.messages;
-- ---------------------------------------------------------------------------

set local lock_timeout = '5s';

drop policy if exists "print_channel_read_by_manager" on realtime.messages;
create policy "print_channel_read_by_manager"
on realtime.messages
for select
to authenticated
using (
  case
    when extension = 'broadcast' and topic ~ '^print:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      public.user_has_restaurant_role(substring(topic from 7)::uuid, 'OWNER')
      or public.user_has_restaurant_role(substring(topic from 7)::uuid, 'ADMIN')
    else false
  end
);

drop policy if exists "print_channel_write_by_manager" on realtime.messages;
create policy "print_channel_write_by_manager"
on realtime.messages
for insert
to authenticated
with check (
  case
    when extension = 'broadcast' and topic ~ '^print:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      public.user_has_restaurant_role(substring(topic from 7)::uuid, 'OWNER')
      or public.user_has_restaurant_role(substring(topic from 7)::uuid, 'ADMIN')
    else false
  end
);
