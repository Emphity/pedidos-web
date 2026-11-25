-- =====================================================================
-- Crear un pedido en UN solo viaje a la base.
-- Valida productos / ingredientes / extras, descuenta stock (atómico),
-- calcula el total con los precios de la base e inserta pedido + líneas.
-- Los errores de negocio salen con SQLSTATE 'PD001' y el mensaje en
-- castellano listo para mostrar (la app los traduce a UserError).
-- p = {
--   customerName, tableLabel?, payment, transferName?,
--   lines: [{ productId, qty, removed: [], added: [], notes }]
-- }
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
