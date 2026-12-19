-- Cambiar un plato ya enviado por otro, o quitarlo (change_order_item), y
-- agregar a una mesa sin mandar a cocina (add_ticket_delivered).
-- Ejecutar como postgres DESPUÉS de 20261219150000. BEGIN ... ROLLBACK.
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
  v_owner uuid; v_a uuid; v_pa numeric; v_b uuid; v_pb numeric; v_table uuid; v_session uuid; v_reg uuid;
  v_o uuid; v_o2 uuid; v_item uuid; v_bill uuid; v_req uuid := gen_random_uuid(); v_res jsonb; v_res2 jsonb; v_kds jsonb; v_t jsonb;
  v_table2 uuid; v_tk jsonb; v_ing uuid;
begin
  select user_id into v_owner from public.restaurant_members
    where restaurant_id = v_r and role in ('OWNER', 'ADMIN') and status = 'ACTIVE' order by role limit 1;
  select p.id, v.price into v_a, v_pa from public.products p join public.product_variants v on v.product_id = p.id
    where p.restaurant_id = v_r and p.active and p.available and v.price > 0
      and (select count(*) from public.product_variants x where x.product_id = p.id) = 1 order by p.id limit 1;
  select p.id, v.price into v_b, v_pb from public.products p join public.product_variants v on v.product_id = p.id
    where p.restaurant_id = v_r and p.active and p.available and v.price > 0 and v.price <> v_pa
      and (select count(*) from public.product_variants x where x.product_id = p.id) = 1 order by p.id limit 1;
  update public.restaurants set billing_enabled = true where id = v_r;
  update public.cash_sessions set status = 'CLOSED', closed_at = now() where restaurant_id = v_r and status = 'OPEN';
  insert into public.cash_registers (restaurant_id, name) values (v_r, 'Caja prueba cambio') returning id into v_reg;
  insert into public.cash_sessions (restaurant_id, register_id, opened_by, opening_float) values (v_r, v_reg, v_owner, 0);
  insert into public.tables (restaurant_id, number, name) values (v_r, 9902, 'Mesa prueba cambio') returning id into v_table;

  perform set_config('role', 'authenticated', true),
          set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  v_o := (public.add_ticket(p_order_id => null, p_table_id => v_table, p_request_id => gen_random_uuid(),
    p_items => jsonb_build_array(jsonb_build_object('product_id', v_a, 'quantity', 1))) ->> 'order_id')::uuid;
  select id into v_session from public.table_sessions where table_id = v_table and closed_at is null;
  v_bill := (public.open_bill(v_session) ->> 'id')::uuid;
  select id into v_item from public.order_items where order_id = v_o;

  -- El único plato del pedido se cambia en un paso.
  v_res := public.change_order_item(v_item, v_req, null, jsonb_build_object('product_id', v_b, 'quantity', 1, 'notes', 'sin sal'));
  v_kds := public.get_kitchen_tickets(v_r, 'pending');
  select t into v_t from jsonb_array_elements(v_kds -> 'tickets') t where t ->> 'ticket_id' = v_res ->> 'ticket_id';
  insert into _t (test, ok) values
    ('cambiar el único plato: el pedido vale lo del nuevo', (select total = v_pb and subtotal = v_pb from public.orders where id = v_o)),
    ('la cuenta también', (select total = v_pb and balance = v_pb from public.bills where id = v_bill)),
    ('cocina recibe otra comanda con el plato nuevo y su nota', v_t #>> '{lines,0,notes}' = 'sin sal' and jsonb_array_length(v_t -> 'lines') = 1),
    ('y el aviso de lo que ya no va', v_t ->> 'order_notes' like 'YA NO PREPARAR: 1 x %'),
    ('la comanda vieja, ya sin platos, sale de cocina', not exists (
      select 1 from jsonb_array_elements(v_kds -> 'tickets') t where jsonb_array_length(t -> 'lines') = 0 and t ->> 'order_id' = v_o::text)),
    ('la línea anterior queda cancelada', (select cancelled from public.order_items where id = v_item));

  v_res2 := public.change_order_item(v_item, v_req, null, jsonb_build_object('product_id', v_b, 'quantity', 1));
  insert into _t (test, ok) values
    ('repetir el mismo envío no cambia nada', (v_res2 ->> 'replayed')::boolean and v_res2 ->> 'ticket_id' = v_res ->> 'ticket_id'
      and (select count(*) from public.order_items where order_id = v_o) = 2);

  begin
    perform public.change_order_item(v_item, gen_random_uuid(), null, null, 'otra vez');
    insert into _t (test, ok) values ('un plato ya quitado no se vuelve a quitar', false);
  exception when others then
    insert into _t (test, ok) values ('un plato ya quitado no se vuelve a quitar', sqlerrm = 'Ese producto ya se había quitado');
  end;

  -- Único plato de la mesa: no se puede quitar, la mesa quedaría abierta y vacía.
  select id into v_item from public.order_items where order_id = v_o and not cancelled;
  begin
    perform public.change_order_item(v_item, gen_random_uuid(), null, null, 'ya no quiere');
    insert into _t (test, ok) values ('el único plato de la mesa no se quita', false);
  exception when others then
    insert into _t (test, ok) values ('el único plato de la mesa no se quita', sqlerrm like 'Es el único producto de la cuenta%');
  end;

  -- 1 de 3, sin avisar a cocina.
  perform public.add_ticket(p_order_id => v_o, p_request_id => gen_random_uuid(),
    p_items => jsonb_build_array(jsonb_build_object('product_id', v_a, 'quantity', 3, 'notes', 'bien cocido')));
  select id into v_item from public.order_items where order_id = v_o and not cancelled and quantity = 3;
  v_res := public.change_order_item(v_item, gen_random_uuid(), 1, null, 'ya no quiere', false);
  insert into _t (test, ok) values
    ('quitar 1 de 3 deja 2 con su nota', (select count(*) = 1 from public.order_items where order_id = v_o and not cancelled and quantity = 2 and notes = 'bien cocido' and subtotal = v_pa * 2)),
    ('en la cuenta se ve 1 quitado, no 3', (select cancelled and quantity = 1 and subtotal = v_pa from public.order_items where id = v_item)),
    ('el total baja solo en uno', (select total = v_pb + v_pa * 2 from public.orders where id = v_o)),
    ('sin aviso no sale comanda', v_res ->> 'ticket_id' is null and (select count(*) = 3 from public.tickets where order_id = v_o)),
    ('queda en auditoría con el motivo', exists (select 1 from public.audit_logs where entity_id = v_item and metadata ->> 'reason' = 'ya no quiere' and (metadata ->> 'quantity')::int = 1));

  -- El único plato de un pedido agregado desde Caja: ese pedido se cancela.
  v_o2 := (public.add_items_to_bill(v_bill, jsonb_build_array(jsonb_build_object('product_id', v_a, 'quantity', 1)), gen_random_uuid(), false) ->> 'added_order_id')::uuid;
  select id into v_item from public.order_items where order_id = v_o2;
  v_res := public.change_order_item(v_item, gen_random_uuid(), null, null, 'se equivocó');
  insert into _t (test, ok) values
    ('el pedido que quedó vacío se cancela', (select status = 'CANCELLED' and cancelled and cancel_reason = 'se equivocó' from public.orders where id = v_o2)),
    ('el aviso va en el otro pedido de la mesa', (v_res ->> 'order_id')::uuid = v_o),
    ('la cuenta vuelve a lo de antes', (select total = v_pb + v_pa * 2 from public.bills where id = v_bill)),
    ('la mesa sigue abierta', (select status = 'ACTIVE' from public.table_sessions where id = v_session));

  -- Con un pago sobre el plato no se toca.
  perform public.set_bill_split(v_bill, 'ITEMS');
  select id into v_item from public.order_items where order_id = v_o and not cancelled and quantity = 2;
  perform public.record_payment(p_bill_id => v_bill, p_method => 'CASH', p_amount => v_pa, p_idempotency_key => gen_random_uuid(),
    p_items => jsonb_build_array(jsonb_build_object('order_item_id', v_item, 'quantity', 1)), p_auto_close => false);
  begin
    perform public.change_order_item(v_item, gen_random_uuid(), 1, null, 'ya no quiere');
    insert into _t (test, ok) values ('un plato ya pagado por alguien no se toca', false);
  exception when others then
    insert into _t (test, ok) values ('un plato ya pagado por alguien no se toca', sqlerrm like 'Alguien ya pagó%');
  end;

  -- Agregar sin cocina a una mesa libre.
  perform set_config('role', 'postgres', true);
  insert into public.tables (restaurant_id, number, name) values (v_r, 9903, 'Mesa prueba sin cocina') returning id into v_table2;
  perform set_config('role', 'authenticated', true);
  v_req := gen_random_uuid();
  v_tk := public.add_ticket_delivered(null, jsonb_build_array(jsonb_build_object('product_id', v_a, 'quantity', 2)), v_req, v_table2);
  v_o := (v_tk ->> 'order_id')::uuid;
  v_kds := public.get_kitchen_tickets(v_r, 'pending');
  insert into _t (test, ok) values
    ('sin cocina: la mesa queda ocupada con su cuenta', (select total = v_pa * 2 and status = 'DELIVERED' from public.orders where id = v_o)
      and (select status from public.tables where id = v_table2) <> 'AVAILABLE'),
    ('sin cocina: no aparece en cocina ni se imprime', not exists (
      select 1 from jsonb_array_elements(v_kds -> 'tickets') t where t ->> 'ticket_id' = v_tk ->> 'ticket_id'));
  v_res := public.add_ticket_delivered(null, jsonb_build_array(jsonb_build_object('product_id', v_a, 'quantity', 2)), v_req, v_table2);
  insert into _t (test, ok) values
    ('sin cocina: repetir el envío no duplica', (v_res ->> 'replayed')::boolean and (select total = v_pa * 2 from public.orders where id = v_o));

  -- Inventario: 10 unidades, 2 vendidas; quitar 1 devuelve 1 y cambiar la otra devuelve la otra.
  perform set_config('role', 'postgres', true);
  insert into public.ingredients (restaurant_id, name, unit, stock_qty, avg_cost, initialized_at)
    values (v_r, 'Insumo prueba cambio', 'unit', 10, 1, now()) returning id into v_ing;
  delete from public.recipe_items where variant_id in (select id from public.product_variants where product_id in (v_a, v_b));
  delete from public.recipes where product_id in (v_a, v_b);
  insert into public.recipes (variant_id, product_id, restaurant_id, tracks)
    select id, product_id, v_r, true from public.product_variants where product_id = v_a;
  insert into public.recipe_items (variant_id, ingredient_id, restaurant_id, quantity, unit, stock_quantity)
    select id, v_ing, v_r, 1, 'unit', 1 from public.product_variants where product_id = v_a;
  insert into public.inventory_settings (restaurant_id, enabled, enabled_at) values (v_r, true, now() - interval '1 hour')
    on conflict (restaurant_id) do update set enabled = true, enabled_at = excluded.enabled_at;
  set constraints all immediate;
  -- Lo vendido antes en esta misma prueba también descuenta: se parte de 10 después de eso.
  perform public.inventory_sync_order(v_o);
  update public.ingredients set stock_qty = 10 where id = v_ing;
  perform set_config('role', 'authenticated', true);
  v_tk := public.add_ticket_delivered(v_o, jsonb_build_array(jsonb_build_object('product_id', v_a, 'quantity', 2)), gen_random_uuid());
  insert into _t (test, ok) values ('inventario: vender 2 baja 2', (select stock_qty = 8 from public.ingredients where id = v_ing));
  select id into v_item from public.order_items where ticket_id = (v_tk ->> 'ticket_id')::uuid;
  perform public.change_order_item(v_item, gen_random_uuid(), 1, null, 'ya no quiere', false);
  insert into _t (test, ok) values ('inventario: quitar 1 de 2 devuelve 1', (select stock_qty = 9 from public.ingredients where id = v_ing));
  select id into v_item from public.order_items where ticket_id = (v_tk ->> 'ticket_id')::uuid and not cancelled;
  perform public.change_order_item(v_item, gen_random_uuid(), null, jsonb_build_object('product_id', v_b, 'quantity', 1), null, false);
  insert into _t (test, ok) values ('inventario: cambiar por otro devuelve el que salió', (select stock_qty = 10 from public.ingredients where id = v_ing));
  select id into v_item from public.order_items where ticket_id = (v_tk ->> 'ticket_id')::uuid and not cancelled;
  perform public.change_order_item(v_item, gen_random_uuid(), null, null, 'ya no quiere', false);

  -- Con una comanda todavía en cocina: esa sigue, la bebida no entra.
  v_tk := public.add_ticket(p_order_id => v_o, p_request_id => gen_random_uuid(),
    p_items => jsonb_build_array(jsonb_build_object('product_id', v_b, 'quantity', 1)));
  v_res := public.add_ticket_delivered(v_o, jsonb_build_array(jsonb_build_object('product_id', v_a, 'quantity', 1)), gen_random_uuid());
  v_kds := public.get_kitchen_tickets(v_r, 'pending');
  insert into _t (test, ok) values
    ('sin cocina: lo que se está cocinando sigue en cocina', (select status = 'PREPARING' and total = v_pa * 3 + v_pb from public.orders where id = v_o)
      and exists (select 1 from jsonb_array_elements(v_kds -> 'tickets') t where t ->> 'ticket_id' = v_tk ->> 'ticket_id')
      and not exists (select 1 from jsonb_array_elements(v_kds -> 'tickets') t where t ->> 'ticket_id' = v_res ->> 'ticket_id'));

  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  begin
    perform public.change_order_item(v_item, gen_random_uuid(), 1, null, 'intruso');
    insert into _t (test, ok) values ('alguien ajeno al restaurante no cambia nada', false);
  exception when others then
    insert into _t (test, ok) values ('alguien ajeno al restaurante no cambia nada', sqlerrm in ('No autorizado para cambiar productos', 'Producto no encontrado'));
  end;
  begin
    perform public.add_ticket_delivered(v_o, jsonb_build_array(jsonb_build_object('product_id', v_a, 'quantity', 1)), gen_random_uuid());
    insert into _t (test, ok) values ('alguien ajeno no agrega sin cocina', false);
  exception when others then
    insert into _t (test, ok) values ('alguien ajeno no agrega sin cocina', sqlerrm in ('No autorizado para tomar pedidos', 'Mesa no encontrada o inactiva', 'Pedido o mesa no encontrados'));
  end;
  perform set_config('role', 'postgres', true);
  insert into _t (test, ok) values
    ('anon no puede llamar add_ticket_delivered', not has_function_privilege('anon', 'public.add_ticket_delivered(uuid,jsonb,uuid,uuid)', 'execute')),
    ('anon no puede llamarla', not has_function_privilege('anon', 'public.change_order_item(uuid,uuid,integer,jsonb,text,boolean)', 'execute'));
end $$;

select n, test, ok from _t order by n;
rollback;
