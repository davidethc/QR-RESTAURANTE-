-- Nota general de la comanda y nombre de quien paga (cuentas separadas).
-- Ejecutar como postgres DESPUÉS de 20261219130000. BEGIN ... ROLLBACK.
-- Usa monky-qa; en una copia local sin monky-qa, el primer restaurante.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';

create temp table _t (n int generated always as identity, test text, ok boolean) on commit drop;
grant select, insert on _t to public;
grant usage on sequence _t_n_seq to public;

do $$
declare
  v_r uuid := (select id from public.restaurants order by (slug = 'monky-qa') desc, created_at limit 1);
  v_owner uuid; v_prod uuid; v_price numeric; v_table uuid; v_session uuid; v_reg uuid;
  v_tk jsonb; v_kds jsonb; v_bill uuid; v_item uuid; v_res jsonb; v_pay uuid; v_pay2 uuid;
begin
  select user_id into v_owner from public.restaurant_members
    where restaurant_id = v_r and role in ('OWNER', 'ADMIN') and status = 'ACTIVE' order by role limit 1;
  select p.id, v.price into v_prod, v_price from public.products p join public.product_variants v on v.product_id = p.id
    where p.restaurant_id = v_r and p.active and p.available and v.price > 0
      and (select count(*) from public.product_variants x where x.product_id = p.id) = 1 order by p.id limit 1;
  update public.restaurants set billing_enabled = true where id = v_r;
  update public.cash_sessions set status = 'CLOSED', closed_at = now() where restaurant_id = v_r and status = 'OPEN';
  insert into public.cash_registers (restaurant_id, name) values (v_r, 'Caja prueba nota') returning id into v_reg;
  insert into public.cash_sessions (restaurant_id, register_id, opened_by, opening_float) values (v_r, v_reg, v_owner, 0);
  insert into public.tables (restaurant_id, number, name) values (v_r, 9901, 'Mesa prueba nota') returning id into v_table;

  perform set_config('role', 'authenticated', true),
          set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  v_tk := public.add_ticket(
    p_order_id => null,
    p_table_id => v_table,
    p_items => jsonb_build_array(jsonb_build_object('product_id', v_prod, 'quantity', 3)),
    p_request_id => gen_random_uuid(),
    p_notes => '  todo sin lechuga  ');
  v_kds := public.get_kitchen_tickets(v_r, 'pending');
  insert into _t (test, ok) values
    ('la nota general llega a cocina, sin espacios de más', exists (
      select 1 from jsonb_array_elements(v_kds -> 'tickets') t
      where t ->> 'ticket_id' = v_tk ->> 'ticket_id' and t ->> 'order_notes' = 'todo sin lechuga'));

  select id into v_session from public.table_sessions where table_id = v_table and closed_at is null;
  v_bill := (public.open_bill(v_session) ->> 'id')::uuid;
  perform public.set_bill_split(v_bill, 'ITEMS');
  perform set_config('role', 'postgres', true);
  select oi.id into v_item from public.order_items oi join public.orders o on o.id = oi.order_id where o.table_session_id = v_session;
  perform set_config('role', 'authenticated', true);

  v_res := public.record_payment(p_bill_id => v_bill, p_method => 'CASH', p_amount => v_price, p_idempotency_key => gen_random_uuid(),
    p_items => jsonb_build_array(jsonb_build_object('order_item_id', v_item, 'quantity', 1)), p_auto_close => false);
  v_pay := (v_res ->> 'payment_id')::uuid;
  perform public.set_payment_payer(array[v_pay], '  Ana   Torres ', '1104567890');
  insert into _t (test, ok) values
    ('el pago guarda nombre y cédula limpios', (select payer_name = 'Ana Torres' and payer_tax_id = '1104567890' from public.payments where id = v_pay)),
    ('el monto no cambia', (select amount = v_price from public.payments where id = v_pay)),
    ('queda registrado en auditoría', exists (select 1 from public.audit_logs where entity_id = v_bill and metadata ->> 'action' = 'SET_PAYMENT_PAYER'));

  v_res := public.record_payment(p_bill_id => v_bill, p_method => 'CASH', p_amount => v_price * 2, p_idempotency_key => gen_random_uuid(),
    p_items => jsonb_build_array(jsonb_build_object('order_item_id', v_item, 'quantity', 2)), p_auto_close => true);
  v_pay2 := (v_res ->> 'payment_id')::uuid;
  perform public.set_payment_payer(array[v_pay2], 'Luis');
  insert into _t (test, ok) values
    ('la última persona deja la cuenta en cero', (v_res #>> '{bill,balance}')::numeric = 0),
    ('el nombre se guarda aunque la cuenta ya esté pagada', (select payer_name = 'Luis' and payer_tax_id is null from public.payments where id = v_pay2));

  begin
    perform public.set_payment_payer(array[gen_random_uuid()], 'Nadie');
    insert into _t (test, ok) values ('un pago inexistente se rechaza', false);
  exception when others then
    insert into _t (test, ok) values ('un pago inexistente se rechaza', sqlerrm = 'Pago no encontrado');
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  begin
    perform public.set_payment_payer(array[v_pay], 'Intruso');
    insert into _t (test, ok) values ('alguien ajeno al restaurante no cambia el nombre', false);
  exception when others then
    insert into _t (test, ok) values ('alguien ajeno al restaurante no cambia el nombre', sqlerrm = 'Pago no encontrado');
  end;
  perform set_config('role', 'postgres', true);
  insert into _t (test, ok) values
    ('anon no puede llamar set_payment_payer', not has_function_privilege('anon', 'public.set_payment_payer(uuid[],text,text)', 'execute')),
    ('anon no puede llamar add_ticket', not exists (select 1 from pg_proc p where p.proname = 'add_ticket' and has_function_privilege('anon', p.oid, 'execute')));
end $$;

select n, test, ok from _t order by n;
rollback;
