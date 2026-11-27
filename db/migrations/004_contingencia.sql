-- =====================================================================
-- 004: endurecer crear_pedido + carga manual de pedidos en papel.
--  - crear_pedido rechaza pedidos sin productos y cantidades fuera de 1..50
--    (la app ya lo valida; esto es la última barrera en la base).
--  - cargar_pedido_manual: para el plan de contingencia. Cuando el sistema se
--    cayó y se tomaron pedidos en papel, finanzas/admin los carga después.
--    Crea el pedido (descuenta stock), lo da por pagado y lo deja en cocina
--    ("en_cola") o directamente "entregado" si ya se sirvió. Todo en un viaje.
-- =====================================================================
create or replace function pedidos.crear_pedido(p jsonb)
returns table(token uuid, number integer)
language plpgsql
security invoker
as $$
#variable_conflict use_column
declare
  l       record;
  s       record;
  v_p     record;
  v_total integer := 0;
  v_id    bigint;
  v_token uuid;
  v_num   integer;
  v_bad   text;
  v_left  integer;
begin
  if jsonb_typeof(p->'lines') is distinct from 'array' or jsonb_array_length(p->'lines') = 0 then
    raise exception using errcode = 'PD001', message = 'El pedido no tiene productos';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p->'lines') e
    where case
      when jsonb_typeof(e->'qty') = 'number' then
        (e->>'qty')::numeric not between 1 and 50
        or (e->>'qty')::numeric <> trunc((e->>'qty')::numeric)
      else true
    end
  ) then
    raise exception using errcode = 'PD001', message = 'Cada producto tiene que ir entre 1 y 50 unidades';
  end if;

  -- Validación línea por línea, en el orden en que llegaron.
  for l in
    select e.value as v
    from jsonb_array_elements(p->'lines') with ordinality as e(value, ord)
    order by e.ord
  loop
    select pr.id, pr.name, pr.price, pr.ingredients, pr.extras, pr.available
      into v_p
      from pedidos.products pr
      where pr.id = (l.v->>'productId')::int;
    if not found then
      raise exception using errcode = 'PD001', message = 'Uno de los productos ya no está en la carta';
    end if;
    if not v_p.available then
      raise exception using errcode = 'PD001', message = format('%s no está disponible por ahora', v_p.name);
    end if;

    select t.r into v_bad
      from jsonb_array_elements_text(coalesce(l.v->'removed', '[]'::jsonb)) with ordinality as t(r, o)
      where not (t.r = any (v_p.ingredients))
      order by t.o limit 1;
    if found then
      raise exception using errcode = 'PD001', message = format('%s no lleva %s', v_p.name, v_bad);
    end if;

    select t.r into v_bad
      from jsonb_array_elements_text(coalesce(l.v->'added', '[]'::jsonb)) with ordinality as t(r, o)
      where not (t.r = any (v_p.extras))
      order by t.o limit 1;
    if found then
      raise exception using errcode = 'PD001', message = format('%s no tiene el extra %s', v_p.name, v_bad);
    end if;

    v_total := v_total + v_p.price * (l.v->>'qty')::int;
  end loop;

  -- Descuento de stock atómico, por id ascendente: si alguien se llevó el
  -- último, no pasa (y la excepción deshace todo).
  for s in
    select (e.value->>'productId')::int as pid, sum((e.value->>'qty')::int)::int as q
    from jsonb_array_elements(p->'lines') as e(value)
    group by 1
    order by 1
  loop
    update pedidos.products
       set stock = stock - s.q
     where id = s.pid and available and stock >= s.q;
    if not found then
      select pr.name, pr.stock into v_p from pedidos.products pr where pr.id = s.pid;
      v_left := coalesce(v_p.stock, 0);
      if v_left > 0 then
        raise exception using errcode = 'PD001',
          message = format('De %s quedan solo %s. Bajá la cantidad y probá de nuevo', v_p.name, v_left);
      else
        raise exception using errcode = 'PD001',
          message = format('%s se agotó. Sacalo del pedido y probá de nuevo', v_p.name);
      end if;
    end if;
  end loop;

  insert into pedidos.orders (customer_name, table_label, payment, transfer_name, total)
  values (
    p->>'customerName',
    nullif(p->>'tableLabel', ''),
    (p->>'payment')::pedidos.medio_pago,
    p->>'transferName',
    v_total
  )
  returning id, pedidos.orders.token, pedidos.orders.number into v_id, v_token, v_num;

  insert into pedidos.order_items
    (order_id, product_id, product_name, category, unit_price, qty, removed, added, notes)
  select v_id, pr.id, pr.name, pr.category, pr.price, (e.value->>'qty')::int,
         array(select jsonb_array_elements_text(coalesce(e.value->'removed', '[]'::jsonb))),
         array(select jsonb_array_elements_text(coalesce(e.value->'added', '[]'::jsonb))),
         coalesce(e.value->>'notes', '')
  from jsonb_array_elements(p->'lines') with ordinality as e(value, ord)
  join pedidos.products pr on pr.id = (e.value->>'productId')::int
  order by e.ord;

  return query select v_token, v_num;
end $$;

revoke all on function pedidos.crear_pedido(jsonb) from public;
grant execute on function pedidos.crear_pedido(jsonb) to pedidos_app;

-- ---------------------------------------------------------------------
-- Carga manual (pedidos tomados en papel durante una caída)
-- destino: 'en_cola' (va a cocina) o 'entregado' (ya se sirvió)
-- ---------------------------------------------------------------------
create or replace function pedidos.cargar_pedido_manual(p jsonb, actor text, destino text)
returns table(token uuid, number integer)
language plpgsql
security invoker
as $$
#variable_conflict use_column
declare
  v_token uuid;
  v_num   integer;
begin
  if destino not in ('en_cola', 'entregado') then
    raise exception using errcode = 'PD001', message = 'Destino inválido para el pedido manual';
  end if;
  if coalesce(trim(actor), '') = '' then
    raise exception using errcode = 'PD001', message = 'Falta quién carga el pedido';
  end if;
  perform set_config('pedidos.actor', actor, true);

  select c.token, c.number into v_token, v_num from pedidos.crear_pedido(p) c;

  update pedidos.orders o set status = 'en_cola', verified_by = actor
   where o.token = v_token;
  if destino = 'entregado' then
    update pedidos.orders o set status = 'en_preparacion', claimed_by = 'Papel' where o.token = v_token;
    update pedidos.orders o set status = 'listo' where o.token = v_token;
    update pedidos.orders o set status = 'entregado' where o.token = v_token;
  end if;

  return query select v_token, v_num;
end $$;

revoke all on function pedidos.cargar_pedido_manual(jsonb, text, text) from public;
grant execute on function pedidos.cargar_pedido_manual(jsonb, text, text) to pedidos_app;

-- La auditoría del alta usa el actor de la transacción si lo hay (carga
-- manual); si no, es el cliente desde su celular. set_config(..., true) es
-- local a la transacción, así que no se filtra entre pedidos.
create or replace function pedidos.despues_de_cambiar_pedido()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    insert into pedidos.order_events (order_id, from_status, to_status, actor)
    values (new.id, null, new.status,
            coalesce(nullif(current_setting('pedidos.actor', true), ''), 'cliente'));
  elsif new.status is distinct from old.status then
    insert into pedidos.order_events (order_id, from_status, to_status, actor)
    values (new.id, old.status, new.status,
            nullif(current_setting('pedidos.actor', true), ''));
  end if;
  perform pg_notify('pedidos_cambios',
    json_build_object('id', new.id, 'number', new.number, 'status', new.status)::text);
  return new;
end $$;
