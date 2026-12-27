-- Canal privado de impresión: solo dueño y administrador de ese restaurante.
-- Ejecutar DESPUÉS de 20261227140000 como supabase_admin (o postgres). BEGIN ... ROLLBACK.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

create temp table _t (n int generated always as identity, test text, ok boolean) on commit drop;
grant select, insert on _t to public;
grant usage on sequence _t_n_seq to public;

-- Realtime crea la partición del día al conectarse alguien; en una copia sin uso falta.
do $$
begin
  if to_regclass('realtime.messages_' || to_char((now() at time zone 'utc')::date, 'YYYY_MM_DD')) is null then
    execute format('create table realtime.messages_prueba partition of realtime.messages for values from (%L) to (%L)',
      (now() at time zone 'utc')::date, (now() at time zone 'utc')::date + 1);
  end if;
end $$;

create function pg_temp.can_write(p_topic text, p_extension text default 'broadcast') returns boolean
language plpgsql as $$
begin
  insert into realtime.messages (topic, extension, event, private, payload) values (p_topic, p_extension, 'print', true, '{}');
  return true;
exception when insufficient_privilege then
  return false;
end $$;

do $$
declare
  v_r uuid := (select id from public.restaurants order by (slug = 'monky-qa') desc, created_at limit 1);
  v_other uuid := gen_random_uuid();
  v_admin uuid; v_waiter uuid; v_kitchen uuid; v_topic text := 'print:' || v_r;
begin
  select user_id into v_admin from public.restaurant_members
    where restaurant_id = v_r and role in ('OWNER', 'ADMIN') and status = 'ACTIVE' limit 1;
  select user_id into v_waiter from public.restaurant_members where restaurant_id = v_r and role = 'WAITER' and status = 'ACTIVE' limit 1;
  select user_id into v_kitchen from public.restaurant_members where restaurant_id = v_r and role = 'KITCHEN' and status = 'ACTIVE' limit 1;

  perform set_config('role', 'authenticated', true),
          set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  insert into _t (test, ok) values ('el administrador escribe en su canal', pg_temp.can_write(v_topic));
  insert into _t (test, ok) values
    ('el administrador lee su canal', exists (select 1 from realtime.messages where topic = v_topic)),
    ('no escribe en el canal de otro restaurante', not pg_temp.can_write('print:' || v_other)),
    ('un tema mal formado se rechaza sin error', not pg_temp.can_write('print:no-es-un-uuid')),
    ('no escribe en la sesión de un cliente', not pg_temp.can_write('session:' || repeat('a', 64))),
    ('solo broadcast, no presence', not pg_temp.can_write(v_topic, 'presence'));

  perform set_config('request.jwt.claims', json_build_object('sub', v_waiter, 'role', 'authenticated')::text, true);
  insert into _t (test, ok) values
    ('el mesero no escribe', not pg_temp.can_write(v_topic)),
    ('el mesero no lee', not exists (select 1 from realtime.messages where topic = v_topic));

  perform set_config('request.jwt.claims', json_build_object('sub', v_kitchen, 'role', 'authenticated')::text, true);
  insert into _t (test, ok) values
    ('cocina no escribe', not pg_temp.can_write(v_topic)),
    ('cocina no lee', not exists (select 1 from realtime.messages where topic = v_topic));

  perform set_config('role', 'anon', true), set_config('request.jwt.claims', '{"role":"anon"}', true);
  insert into _t (test, ok) values
    ('sin sesión no escribe', not pg_temp.can_write(v_topic)),
    ('sin sesión no lee', not exists (select 1 from realtime.messages where topic = v_topic));
end $$;

select n, case when ok then 'OK' else 'FALLA' end as r, test from _t order by n;
rollback;
