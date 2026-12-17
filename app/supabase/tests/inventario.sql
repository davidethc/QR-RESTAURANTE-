-- Inventario, compras, conteos, gastos y ganancia. Ejecutar como superusuario
-- DESPUÉS de 20261217120000 y 20261217130000. Crea su propio restaurante, así
-- que sirve en cualquier base. Todo dentro de BEGIN ... ROLLBACK.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';

create temp table _inv (n int generated always as identity, test text, ok boolean) on commit drop;
grant select, insert on _inv to public;
grant usage on sequence _inv_n_seq to public;

-- Corre una sentencia que DEBE fallar y devuelve su mensaje.
create function pg_temp.fails(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end;
$$;
grant execute on function pg_temp.fails(text) to public;

do $$
declare
  v_r uuid := gen_random_uuid(); v_owner uuid := gen_random_uuid(); v_waiter uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_cat uuid; v_zone uuid; v_t1 uuid; v_t2 uuid; v_reg uuid; v_cs uuid;
  p_cuy uuid; p_medio uuid; p_mixto uuid; p_beer uuid; p_cafe uuid;
  s_cuy uuid; s_medio uuid; s_mixto uuid; s_beer uuid; s_cafe uuid;
  i_cuy uuid; i_cost uuid; i_beer uuid;
  v_o jsonb; v_o2 jsonb; v_j jsonb; v_c jsonb; v_key uuid := gen_random_uuid(); v_sup uuid; v_item uuid; v_bill jsonb;
  v_n numeric; v_msg text; v_cashier uuid := gen_random_uuid();
begin
  insert into auth.users (id, email) values
    (v_owner, v_owner || '@t.test'), (v_waiter, v_waiter || '@t.test'), (v_other, v_other || '@t.test'), (v_cashier, v_cashier || '@t.test');
  insert into public.restaurants (id, name, slug, billing_enabled) values (v_r, 'Prueba inventario', 'inv-' || left(v_r::text, 8), true);
  insert into public.restaurant_members (restaurant_id, user_id, role, status) values
    (v_r, v_owner, 'OWNER', 'ACTIVE'), (v_r, v_waiter, 'WAITER', 'ACTIVE');
  insert into public.categories (restaurant_id, name) values (v_r, 'Platos') returning id into v_cat;
  insert into public.products (restaurant_id, category_id, name, price) values (v_r, v_cat, 'Cuy entero', 20) returning id into p_cuy;
  insert into public.products (restaurant_id, category_id, name, price) values (v_r, v_cat, '1/2 Cuy', 10) returning id into p_medio;
  insert into public.products (restaurant_id, category_id, name, price) values (v_r, v_cat, 'Medio cuy y costilla', 15) returning id into p_mixto;
  insert into public.products (restaurant_id, category_id, name, price) values (v_r, v_cat, 'Cerveza', 4) returning id into p_beer;
  insert into public.products (restaurant_id, category_id, name, price) values (v_r, v_cat, 'Café', 1) returning id into p_cafe;
  select id into s_cuy from public.product_variants where product_id = p_cuy;
  select id into s_medio from public.product_variants where product_id = p_medio;
  select id into s_mixto from public.product_variants where product_id = p_mixto;
  select id into s_beer from public.product_variants where product_id = p_beer;
  select id into s_cafe from public.product_variants where product_id = p_cafe;
  select id into v_reg from public.cash_registers where restaurant_id = v_r limit 1;
  if v_reg is null then
    insert into public.cash_registers (restaurant_id, name) values (v_r, 'Caja') returning id into v_reg;
  end if;
  set constraints all immediate;

  perform set_config('role', 'authenticated', true),
          set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  v_zone := public.create_zone(v_r, 'Salón', 10, 10);
  v_t1 := public.create_table(v_zone, 1, 1, 1);
  v_t2 := public.create_table(v_zone, 4, 1, 2);

  -- Arranque por pasos -------------------------------------------------------
  insert into _inv (test, ok) values ('sin insumos no activa',
    pg_temp.fails(format('select public.set_inventory_settings(%L, true, true)', v_r)) like 'Primero agrega%');
  perform public.add_ingredients(v_r, jsonb_build_array(
    jsonb_build_object('name', 'Cuy', 'unit', 'unit', 'category', 'carnes'),
    jsonb_build_object('name', 'Costilla', 'unit', 'lb', 'category', 'carnes'),
    jsonb_build_object('name', 'Cerveza', 'unit', 'unit', 'category', 'bebidas', 'variant_id', s_beer)));
  select id into i_cuy from public.ingredients where restaurant_id = v_r and name = 'Cuy';
  select id into i_cost from public.ingredients where restaurant_id = v_r and name = 'Costilla';
  select id into i_beer from public.ingredients where restaurant_id = v_r and name = 'Cerveza';
  insert into _inv (test, ok) values
    ('agregar dos veces no duplica', public.add_ingredients(v_r, '[{"name":"cuy","unit":"unit"}]') = 0),
    ('bebida crea receta 1 a 1', exists (select 1 from public.recipe_items where variant_id = s_beer and stock_quantity = 1)),
    ('sin stock inicial no activa',
      pg_temp.fails(format('select public.set_inventory_settings(%L, true, true)', v_r)) like 'Falta decir%');
  perform public.set_initial_stock(v_r, jsonb_build_array(
    jsonb_build_object('ingredient_id', i_cuy, 'quantity', 2, 'unit_cost', 8, 'min_stock', 1),
    jsonb_build_object('ingredient_id', i_cost, 'quantity', 10, 'unit_cost', 3),
    jsonb_build_object('ingredient_id', i_beer, 'quantity', 24, 'unit_cost', 1.5)));
  perform public.set_initial_stock(v_r, jsonb_build_array(jsonb_build_object('ingredient_id', i_cost, 'quantity', 5, 'unit_cost', 3)));
  insert into _inv (test, ok) values
    ('corregir el stock inicial lo reemplaza', (select stock_qty from public.ingredients where id = i_cost) = 5
       and (select count(*) from public.stock_movements where ingredient_id = i_cost) = 1),
    ('sin recetas no activa',
      pg_temp.fails(format('select public.set_inventory_settings(%L, true, true)', v_r)) like 'Faltan 4 plato%');
  perform public.save_recipes(v_r, jsonb_build_array(
    jsonb_build_object('variant_id', s_cuy, 'tracks', true, 'items', jsonb_build_array(jsonb_build_object('ingredient_id', i_cuy, 'quantity', 1, 'unit', 'unit'))),
    jsonb_build_object('variant_id', s_medio, 'tracks', true, 'items', jsonb_build_array(jsonb_build_object('ingredient_id', i_cuy, 'quantity', 0.5, 'unit', 'unit'))),
    jsonb_build_object('variant_id', s_mixto, 'tracks', true, 'items', jsonb_build_array(
      jsonb_build_object('ingredient_id', i_cuy, 'quantity', 0.5, 'unit', 'unit'),
      jsonb_build_object('ingredient_id', i_cost, 'quantity', 8, 'unit', 'oz'))),
    jsonb_build_object('variant_id', s_cafe, 'tracks', false)));
  insert into _inv (test, ok) values
    ('8 oz se guardan como media libra', (select stock_quantity from public.recipe_items where variant_id = s_mixto and ingredient_id = i_cost) = 0.5),
    ('medida incompatible se rechaza', pg_temp.fails(format(
      'select public.save_recipes(%L, %L)', v_r, jsonb_build_array(jsonb_build_object('variant_id', s_cafe, 'tracks', true,
        'items', jsonb_build_array(jsonb_build_object('ingredient_id', i_cost, 'quantity', 1, 'unit', 'ml')))))) like '%no es compatible%'),
    ('receta vacía se rechaza', pg_temp.fails(format(
      'select public.save_recipes(%L, %L)', v_r, jsonb_build_array(jsonb_build_object('variant_id', s_cafe, 'tracks', true, 'items', '[]'::jsonb)))) like 'Agrega al menos%');

  -- Antes de activar, vender no descuenta
  v_o := public.add_ticket(null, jsonb_build_array(jsonb_build_object('product_id', p_medio, 'quantity', 1)), gen_random_uuid(), v_t2);
  insert into _inv (test, ok) values ('sin activar no descuenta', (select stock_qty from public.ingredients where id = i_cuy) = 2);

  perform public.set_inventory_settings(v_r, true, true);
  reset role;
  update public.order_items set created_at = now() - interval '1 minute' where order_id = (v_o ->> 'order_id')::uuid;
  set local role authenticated;
  perform public.mark_order_delivered((v_o ->> 'order_id')::uuid);
  insert into _inv (test, ok) values ('lo vendido antes de activar no descuenta al entregarse', (select stock_qty from public.ingredients where id = i_cuy) = 2);

  -- Venta --------------------------------------------------------------------
  v_o := public.add_ticket(null, jsonb_build_array(
    jsonb_build_object('product_id', p_mixto, 'quantity', 2),
    jsonb_build_object('product_id', p_beer, 'quantity', 3),
    jsonb_build_object('product_id', p_cafe, 'quantity', 1)), gen_random_uuid(), v_t1);
  insert into _inv (test, ok) values
    ('al ir a cocina descuenta el cuy', (select stock_qty from public.ingredients where id = i_cuy) = 1),
    ('y la costilla', (select stock_qty from public.ingredients where id = i_cost) = 4),
    ('y la cerveza', (select stock_qty from public.ingredients where id = i_beer) = 21),
    ('costo del plato al vender', (select unit_cost from public.order_items where order_id = (v_o ->> 'order_id')::uuid and product_id = p_mixto) = 5.5),
    ('lo que no descuenta queda sin costo', (select unit_cost from public.order_items where order_id = (v_o ->> 'order_id')::uuid and product_id = p_cafe) is null);
  perform public.mark_order_delivered((v_o ->> 'order_id')::uuid);
  insert into _inv (test, ok) values ('entregar no descuenta otra vez', (select stock_qty from public.ingredients where id = i_cuy) = 1);

  -- Agotado automático --------------------------------------------------------
  v_o2 := public.add_ticket((v_o ->> 'order_id')::uuid, jsonb_build_array(jsonb_build_object('product_id', p_medio, 'quantity', 1)), gen_random_uuid(), v_t1);
  insert into _inv (test, ok) values
    ('queda medio cuy: cuy entero agotado', (select not available and auto_sold_out from public.availability where item_id = s_cuy)),
    ('medio cuy sigue disponible', (select coalesce(bool_and(available), true) from public.availability where item_id = s_medio)),
    ('no se puede pedir lo agotado', pg_temp.fails(format('select public.add_ticket(%L, %L, gen_random_uuid(), %L)',
       v_o ->> 'order_id', jsonb_build_array(jsonb_build_object('product_id', p_cuy, 'quantity', 1)), v_t1)) is not null);
  perform public.set_item_availability('variant', s_cuy, true);
  perform public.add_ticket((v_o ->> 'order_id')::uuid, jsonb_build_array(jsonb_build_object('product_id', p_beer, 'quantity', 1)), gen_random_uuid(), v_t1);
  perform public.add_ticket((v_o ->> 'order_id')::uuid, jsonb_build_array(jsonb_build_object('product_id', p_medio, 'quantity', 1)), gen_random_uuid(), v_t1);
  insert into _inv (test, ok) values
    ('si la persona lo reactiva, no se lo vuelve a quitar', (select available and not auto_sold_out from public.availability where item_id = s_cuy)),
    ('en cero se agotan medio y mixto', (select count(*) from public.availability where item_id in (s_medio, s_mixto) and not available and auto_sold_out) = 2);

  -- Cancelar una línea devuelve -----------------------------------------------
  select id into v_item from public.order_items where order_id = (v_o ->> 'order_id')::uuid and product_id = p_medio order by created_at desc, id limit 1;
  perform public.cancel_order_item(v_item, 'se equivocó');
  insert into _inv (test, ok) values
    ('cancelar devuelve el stock', (select stock_qty from public.ingredients where id = i_cuy) = 0.5),
    ('y el medio cuy vuelve a la carta', (select available from public.availability where item_id = s_medio)),
    ('historial cuadra con el stock', not exists (
      select 1 from public.ingredients i where i.restaurant_id = v_r
        and i.stock_qty <> (select sum(quantity) from public.stock_movements m where m.ingredient_id = i.id)));

  -- Compras --------------------------------------------------------------------
  v_j := public.save_supplier(v_r, null, 'Granja El Cuy', null, '0990000000');
  v_sup := (v_j ->> 'id')::uuid;
  insert into _inv (test, ok) values
    ('caja cerrada: no deja pagar en efectivo', pg_temp.fails(format('select public.create_purchase(%L, %L, %L, ''cash'', public.business_today(%L), gen_random_uuid())',
      v_r, v_sup, jsonb_build_array(jsonb_build_object('ingredient_id', i_cuy, 'quantity', 1, 'total_cost', 9)), v_r)) like 'La caja está cerrada%'),
    ('a crédito exige proveedor', pg_temp.fails(format('select public.create_purchase(%L, null, %L, ''credit'', public.business_today(%L), gen_random_uuid())',
      v_r, jsonb_build_array(jsonb_build_object('ingredient_id', i_cuy, 'quantity', 1, 'total_cost', 9)), v_r)) like '%proveedor le debes');
  v_cs := (public.open_cash_session(v_reg, 100) ->> 'id')::uuid;
  v_j := public.create_purchase(v_r, v_sup, jsonb_build_array(jsonb_build_object('ingredient_id', i_cuy, 'quantity', 1.5, 'total_cost', 15)),
                                'cash', public.business_today(v_r), v_key, 'F-1');
  v_c := public.create_purchase(v_r, v_sup, jsonb_build_array(jsonb_build_object('ingredient_id', i_cuy, 'quantity', 1.5, 'total_cost', 15)),
                                'cash', public.business_today(v_r), v_key, 'F-1');
  insert into _inv (test, ok) values
    ('la compra sube el stock una sola vez', (select stock_qty from public.ingredients where id = i_cuy) = 2 and (v_c ->> 'replayed')::boolean),
    ('costo promedio ponderado', (select avg_cost from public.ingredients where id = i_cuy) = round((0.5 * 8 + 1.5 * 10) / 2, 6)),
    ('sale de la caja, ligada a la compra', (select amount = 15 and reason = 'SUPPLIER_PAYMENT' and description = 'Compra 1 · Granja El Cuy'
       from public.cash_movements where purchase_id = (v_j ->> 'id')::uuid)),
    ('llegó cuy: cuy entero y mixto vuelven', (select bool_and(available) from public.availability where item_id in (s_cuy, s_mixto)));
  v_c := public.create_purchase(v_r, v_sup, jsonb_build_array(jsonb_build_object('ingredient_id', i_cost, 'quantity', 4, 'total_cost', 16)),
                                'credit', public.business_today(v_r), gen_random_uuid());
  insert into _inv (test, ok) values
    ('a crédito queda debiendo', (public.list_suppliers(v_r) -> 0 ->> 'owed')::numeric = 16),
    ('no se archiva un proveedor al que se le debe', pg_temp.fails(format('select public.archive_supplier(%L)', v_sup)) like 'Todavía le debes%');
  perform public.pay_purchase((v_c ->> 'id')::uuid, 'transfer');
  insert into _inv (test, ok) values
    ('pagada', (public.list_suppliers(v_r) -> 0 ->> 'owed')::numeric = 0),
    ('no se paga dos veces', pg_temp.fails(format('select public.pay_purchase(%L, ''transfer'')', v_c ->> 'id')) like '%ya está pagada');
  perform public.void_purchase((v_j ->> 'id')::uuid, 'era otra factura');
  insert into _inv (test, ok) values
    ('anular saca el stock', (select stock_qty from public.ingredients where id = i_cuy) = 0.5),
    ('y recupera el costo anterior', (select avg_cost from public.ingredients where id = i_cuy) = 8),
    ('y el efectivo vuelve a la caja', (select sum(case when type = 'IN' then amount else -amount end) from public.cash_movements where purchase_id = (v_j ->> 'id')::uuid) = 0),
    ('no se anula dos veces', pg_temp.fails(format('select public.void_purchase(%L, ''otra vez'')', v_j ->> 'id')) like '%ya está anulada');

  -- Conteo: se aplica la diferencia contra lo que se veía ---------------------
  v_j := public.post_inventory_count(v_r, jsonb_build_array(
    jsonb_build_object('ingredient_id', i_beer, 'seen', 21, 'counted', 18)), gen_random_uuid());
  insert into _inv (test, ok) values
    ('conteo con una venta en medio', (select stock_qty from public.ingredients where id = i_beer) = 17),
    ('valor de la diferencia', (v_j ->> 'diff_value')::numeric = -4.5),
    ('tras moverse ya no se edita el inicial', pg_temp.fails(format('select public.set_initial_stock(%L, %L)', v_r,
       jsonb_build_array(jsonb_build_object('ingredient_id', i_beer, 'quantity', 1)))) like '%corrígelo con un conteo');

  -- Gastos y ganancia ----------------------------------------------------------
  v_key := gen_random_uuid();
  v_j := public.create_expense(v_r, 'gas', 3, 'cash', public.business_today(v_r), v_key);
  v_j := public.create_expense(v_r, 'gas', 3, 'cash', public.business_today(v_r), v_key);
  perform public.create_expense(v_r, 'arriendo', 10, 'transfer', public.business_today(v_r), gen_random_uuid());
  insert into _inv (test, ok) values
    ('gasto repetido no duplica', (select count(*) from public.cash_movements where expense_id = (v_j ->> 'id')::uuid) = 1),
    ('otros exige nota', pg_temp.fails(format('select public.create_expense(%L, ''otros'', 3, ''transfer'', public.business_today(%L), gen_random_uuid())', v_r, v_r)) like 'Escribe de qué%');
  select public.open_bill(o.table_session_id) into v_bill from public.orders o where o.id = (v_o ->> 'order_id')::uuid;
  perform public.record_payment((v_bill ->> 'id')::uuid, 'CASH', (v_bill ->> 'balance')::numeric, gen_random_uuid());
  v_j := public.report_profit(v_r, 1);
  -- 2 mixtos (5.50) + 4 cervezas (1.50) + 1 medio cuy (4.00) = 21.00 · vendido 30+16+1+10 = 57
  insert into _inv (test, ok) values
    ('vendido', (v_j ->> 'sold')::numeric = 57),
    ('costo sin lo cancelado', (v_j ->> 'cost')::numeric = 21),
    ('vendido sin costo (café)', (v_j ->> 'uncosted_sold')::numeric = 1),
    ('gastos', (v_j ->> 'expenses_total')::numeric = 13),
    ('ganancia = vendido − costo − faltante − gastos', (v_j ->> 'profit')::numeric = 57 - 21 - 4.5 - 13),
    ('más vendidos no cuenta cancelados', (select (e ->> 'quantity')::int from jsonb_array_elements(public.get_sales_report(v_r, 1) -> 'top_products') e
       where e ->> 'name' = '1/2 Cuy') = 2);
  select public.report_profit(v_r, 1) -> 'expenses' -> 0 ->> 'id' into v_msg;
  perform public.void_expense(v_msg::uuid);
  insert into _inv (test, ok) values ('anular gasto lo saca de la ganancia', jsonb_array_length(public.report_profit(v_r, 1) -> 'expenses') = 1);

  -- Pausar: vuelve lo que el sistema agotó y deja de descontar -----------------
  perform public.post_inventory_count(v_r, jsonb_build_array(jsonb_build_object('ingredient_id', i_cuy, 'seen', 0.5, 'counted', 0)), gen_random_uuid());
  insert into _inv (test, ok) values ('conteo en cero agota', exists (select 1 from public.availability where item_id = s_medio and not available));
  perform public.set_inventory_settings(v_r, false, true);
  insert into _inv (test, ok) values ('pausar devuelve los platos a la carta',
    not exists (select 1 from public.availability where restaurant_id = v_r and not available));
  perform public.set_inventory_settings(v_r, true, true);
  insert into _inv (test, ok) values ('activar marca lo que no alcanza',
    (select count(*) from public.availability where restaurant_id = v_r and not available and auto_sold_out) = 3);
  insert into _inv (test, ok) values ('no se archiva un insumo en recetas',
    pg_temp.fails(format('select public.archive_ingredient(%L)', i_cuy)) like 'Lo usan estas recetas%');

  -- Un fallo del inventario no tumba la venta ---------------------------------
  reset role;
  alter table public.stock_movements add constraint _boom check (type <> 'SALE') not valid;
  set local role authenticated;
  v_o := public.create_counter_sale(jsonb_build_array(jsonb_build_object('product_id', p_beer, 'quantity', 1)), gen_random_uuid(), null, null, v_r);
  reset role;
  insert into _inv (test, ok) values ('si el inventario falla, la venta sigue y queda anotado',
    v_o is not null and exists (select 1 from public.audit_logs where restaurant_id = v_r and metadata ->> 'action' = 'STOCK_SYNC_FAILED'));
  alter table public.stock_movements drop constraint _boom;

  -- Permisos ------------------------------------------------------------------
  insert into public.restaurant_members (restaurant_id, user_id, role, roles, status, cash_register_ids)
  values (v_r, v_cashier, 'WAITER', array['CASHIER'], 'ACTIVE', array[v_reg]);
  perform set_config('role', 'authenticated', true),
          set_config('request.jwt.claims', json_build_object('sub', v_cashier, 'role', 'authenticated')::text, true);
  v_j := public.create_expense(v_r, 'mercado', 2, 'cash', public.business_today(v_r), gen_random_uuid(), 'hielo', v_cs);
  insert into _inv (test, ok) values
    ('la cajera anota un gasto de su caja', (v_j ->> 'category') = 'mercado'),
    ('pero no uno por transferencia', pg_temp.fails(format('select public.create_expense(%L, ''gas'', 3, ''transfer'', public.business_today(%L), gen_random_uuid())', v_r, v_r)) like 'No autorizado%'),
    ('ni ve la ganancia', pg_temp.fails(format('select public.report_profit(%L, 1)', v_r)) like 'No autorizado%');
  perform set_config('role', 'authenticated', true),
          set_config('request.jwt.claims', json_build_object('sub', v_waiter, 'role', 'authenticated')::text, true);
  insert into _inv (test, ok) values
    ('mesero no ve el inventario', pg_temp.fails(format('select public.get_inventory(%L)', v_r)) like 'No autorizado%'),
    ('mesero no lee las tablas', not exists (select 1 from public.ingredients)),
    ('mesero no registra gastos', pg_temp.fails(format('select public.create_expense(%L, ''gas'', 3, ''cash'', public.business_today(%L), gen_random_uuid())', v_r, v_r)) like 'No autorizado%'),
    ('mesero no ve la ganancia', pg_temp.fails(format('select public.report_profit(%L, 1)', v_r)) like 'No autorizado%');
  perform set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
  insert into _inv (test, ok) values
    ('otra persona no compra aquí', pg_temp.fails(format('select public.create_purchase(%L, null, ''[]'', ''transfer'', current_date, gen_random_uuid())', v_r)) like 'No autorizado%'),
    ('ni archiva por id', pg_temp.fails(format('select public.archive_ingredient(%L)', i_cuy)) like 'No autorizado%'),
    ('escribir directo está cerrado', pg_temp.fails('update public.ingredients set stock_qty = 0') like '%permission denied%');
  reset role;
  insert into _inv (test, ok)
  select 'anon no ejecuta ' || p.proname, not has_function_privilege('anon', p.oid, 'execute')
  from pg_proc p where p.pronamespace = 'public'::regnamespace
    and (p.proname like '%inventory%' or p.proname like '%ingredient%' or p.proname like '%purchase%' or p.proname like '%recipe%'
         or p.proname like '%supplier%' or p.proname like '%expense%' or p.proname in ('set_initial_stock', 'list_stock_movements', 'report_profit'));
  insert into _inv (test, ok)
  select 'interna cerrada ' || p.proname, not has_function_privilege('authenticated', p.oid, 'execute')
  from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('inventory_apply', 'inventory_sync_order', 'inventory_lock', 'inventory_guard', 'inventory_refresh_sold_out', 'inventory_cash_session', 'purchase_json');
end;
$$;

select case when ok then 'ok' else 'FALLA' end as resultado, test from _inv order by ok, n;
do $$
begin
  if exists (select 1 from _inv where ok is not true) then raise exception 'Hay pruebas que fallan'; end if;
end;
$$;
rollback;
