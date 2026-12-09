-- =====================================================================
-- Reservas de stock desde el carrito
--
-- Antes el stock se descontaba recién al confirmar el pedido: alguien podía
-- armar un carrito con 35 panchos y enterarse al final de que quedaban 10, y
-- dos personas podían "tener" el último en el carrito a la vez.
--
-- Ahora, apenas algo entra al carrito, se reserva: products.stock pasa a ser
-- lo que queda LIBRE para los demás (lo reservado ya está descontado). Cada
-- celular se identifica con un session_id (uuid al azar, sin datos personales).
--
--   - sincronizar_reservas: deja las reservas de una sesión igual a lo que hay
--     en su carrito (sube, baja o libera) y devuelve cuánto le tocó de cada uno.
--   - crear_pedido: convierte las reservas de la sesión en el pedido.
--   - Las reservas vencen solas si el celular deja de renovarlas (carrito
--     abandonado) y el stock vuelve: liberar_reservas_vencidas.
--   - Cada cambio de stock avisa por NOTIFY 'pedidos_stock' para que los
--     celulares vean al instante lo que queda.
--
-- Orden de bloqueo: siempre productos por id ascendente ANTES de tocar
-- cart_holds, para que dos operaciones a la vez no se traben entre sí.
-- =====================================================================

create table if not exists pedidos.cart_holds (
  session_id  uuid not null,
  product_id  integer not null references pedidos.products(id) on delete cascade,
  qty         integer not null check (qty > 0),
  expires_at  timestamptz not null,
  updated_at  timestamptz not null default now(),
  primary key (session_id, product_id)
);

create index if not exists cart_holds_expires_idx on pedidos.cart_holds (expires_at);
create index if not exists cart_holds_product_idx on pedidos.cart_holds (product_id);

grant select, insert, update, delete on pedidos.cart_holds to pedidos_app;
alter table pedidos.cart_holds enable row level security;
drop policy if exists app_todo on pedidos.cart_holds;
create policy app_todo on pedidos.cart_holds for all to pedidos_app using (true) with check (true);

-- ---------------------------------------------------------------------
-- Aviso de cambios de stock. Es por fila, pero Postgres junta los NOTIFY
-- iguales de una misma transacción en uno solo, y solo se dispara si de
-- verdad cambió el stock o la disponibilidad.
-- ---------------------------------------------------------------------
create or replace function pedidos.avisar_stock()
returns trigger language plpgsql as $$
begin
  perform pg_notify('pedidos_stock', '');
  return null;
end $$;

drop trigger if exists products_aviso_stock on pedidos.products;
create trigger products_aviso_stock
  after update on pedidos.products
  for each row
  when (old.stock is distinct from new.stock or old.available is distinct from new.available)
  execute function pedidos.avisar_stock();

drop trigger if exists products_aviso_alta on pedidos.products;
create trigger products_aviso_alta
  after insert on pedidos.products
  for each row execute function pedidos.avisar_stock();

-- ---------------------------------------------------------------------
-- Devuelve al stock las reservas vencidas. Devuelve cuántos productos tocó.
-- ---------------------------------------------------------------------
create or replace function pedidos.liberar_reservas_vencidas()
returns integer
language plpgsql
security invoker
as $$
declare
  v_n integer;
begin
  if not exists (select 1 from pedidos.cart_holds h where h.expires_at < now()) then
    return 0;
  end if;

  perform 1 from pedidos.products pr
   where pr.id in (select h.product_id from pedidos.cart_holds h where h.expires_at < now())
   order by pr.id
   for update;

  with d as (
    delete from pedidos.cart_holds h where h.expires_at < now()
    returning h.product_id, h.qty
  ), s as (
    select d.product_id, sum(d.qty)::int as q from d group by d.product_id
  )
  update pedidos.products p
     set stock = p.stock + s.q
    from s
   where p.id = s.product_id;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ---------------------------------------------------------------------
-- Deja las reservas de la sesión igual al carrito.
--   p_wanted = {"<productId>": cantidad, ...}  (lo que no figura se libera)
-- A cada producto le da lo que pide si alcanza; si no, lo que quede.
-- Devuelve TODOS los productos: lo reservado por esta sesión y lo libre.
-- ---------------------------------------------------------------------
create or replace function pedidos.sincronizar_reservas(
  p_session uuid,
  p_wanted jsonb,
  p_ttl_seconds integer default 600
)
returns table(r_product integer, r_held integer, r_stock integer, r_available boolean)
language plpgsql
security invoker
as $$
declare
  w       record;
  v_stock integer;
  v_avail boolean;
  v_new   integer;
  v_exp   timestamptz := now() + make_interval(secs => greatest(p_ttl_seconds, 60));
begin
  -- 1) bloquear, en orden, todo lo que se va a tocar
  perform 1 from pedidos.products pr
   where pr.id in (
     select h.product_id from pedidos.cart_holds h
      where h.session_id = p_session or h.expires_at < now()
     union
     select e.key::int from jsonb_each_text(coalesce(p_wanted, '{}'::jsonb)) e
      where e.key ~ '^[0-9]{1,9}$'
   )
   order by pr.id
   for update;

  -- 2) lo vencido (de cualquiera) vuelve al stock
  with d as (
    delete from pedidos.cart_holds h where h.expires_at < now()
    returning h.product_id, h.qty
  ), s as (
    select d.product_id, sum(d.qty)::int as q from d group by d.product_id
  )
  update pedidos.products p set stock = p.stock + s.q
    from s where p.id = s.product_id;

  -- 3) ajustar producto por producto
  for w in
    select coalesce(x.pid, h.product_id) as pid,
           coalesce(x.q, 0) as want,
           coalesce(h.qty, 0) as old
    from (
      select e.key::int as pid, least(greatest(e.value::int, 0), 1000) as q
      from jsonb_each_text(coalesce(p_wanted, '{}'::jsonb)) e
      where e.key ~ '^[0-9]{1,9}$' and e.value ~ '^[0-9]{1,6}$'
    ) x
    full join (
      select h.product_id, h.qty from pedidos.cart_holds h where h.session_id = p_session
    ) h on h.product_id = x.pid
    order by 1
  loop
    select pr.stock, pr.available into v_stock, v_avail
      from pedidos.products pr where pr.id = w.pid;
    if not found then
      continue; -- producto inexistente: no hay nada que reservar
    end if;

    v_new := case when v_avail then least(w.want, v_stock + w.old) else 0 end;

    if v_new <> w.old then
      update pedidos.products set stock = stock + w.old - v_new where id = w.pid;
    end if;

    if v_new = 0 then
      delete from pedidos.cart_holds h where h.session_id = p_session and h.product_id = w.pid;
    else
      insert into pedidos.cart_holds as h (session_id, product_id, qty, expires_at, updated_at)
      values (p_session, w.pid, v_new, v_exp, now())
      on conflict (session_id, product_id)
      do update set qty = excluded.qty, expires_at = excluded.expires_at, updated_at = now();
    end if;
  end loop;

  return query
    select p.id, coalesce(h.qty, 0), p.stock, p.available
    from pedidos.products p
    left join pedidos.cart_holds h on h.product_id = p.id and h.session_id = p_session
    order by p.id;
end $$;

revoke all on function pedidos.liberar_reservas_vencidas() from public;
grant execute on function pedidos.liberar_reservas_vencidas() to pedidos_app;
revoke all on function pedidos.sincronizar_reservas(uuid, jsonb, integer) from public;
grant execute on function pedidos.sincronizar_reservas(uuid, jsonb, integer) to pedidos_app;

-- ---------------------------------------------------------------------
-- crear_pedido: igual que en 002, pero usa las reservas de la sesión
-- (p->>'holdSession'). Lo reservado por esta sesión cuenta como suyo; lo que
-- quedó reservado y no entró al pedido vuelve al stock.
-- ---------------------------------------------------------------------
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
  v_hold  integer;
  v_sess  uuid;
begin
  if coalesce(p->>'holdSession', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_sess := (p->>'holdSession')::uuid;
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

  -- Bloquear, por id ascendente, los productos del pedido, los reservados por
  -- esta sesión y los de reservas vencidas; después liberar las vencidas.
  perform 1 from pedidos.products pr
   where pr.id in (
     select (e.value->>'productId')::int from jsonb_array_elements(p->'lines') as e(value)
     union
     select h.product_id from pedidos.cart_holds h
      where h.session_id = v_sess or h.expires_at < now()
   )
   order by pr.id
   for update;

  with d as (
    delete from pedidos.cart_holds h where h.expires_at < now()
    returning h.product_id, h.qty
  ), sv as (
    select d.product_id, sum(d.qty)::int as q from d group by d.product_id
  )
  update pedidos.products pp set stock = pp.stock + sv.q
    from sv where pp.id = sv.product_id;

  -- Descuento: lo reservado por esta sesión se suma a lo libre.
  for s in
    select (e.value->>'productId')::int as pid, sum((e.value->>'qty')::int)::int as q
    from jsonb_array_elements(p->'lines') as e(value)
    group by 1
    order by 1
  loop
    v_hold := 0;
    if v_sess is not null then
      delete from pedidos.cart_holds h
       where h.session_id = v_sess and h.product_id = s.pid
      returning h.qty into v_hold;
      v_hold := coalesce(v_hold, 0);
    end if;

    update pedidos.products
       set stock = stock + v_hold - s.q
     where id = s.pid and available and stock + v_hold >= s.q;
    if not found then
      select pr.name, pr.stock into v_p from pedidos.products pr where pr.id = s.pid;
      v_left := coalesce(v_p.stock, 0) + v_hold;
      if v_left > 0 then
        raise exception using errcode = 'PD001',
          message = format('De %s quedan solo %s. Bajá la cantidad y probá de nuevo', v_p.name, v_left);
      else
        raise exception using errcode = 'PD001',
          message = format('%s se agotó. Sacalo del pedido y probá de nuevo', v_p.name);
      end if;
    end if;
  end loop;

  -- Lo que la sesión tenía reservado y no pidió vuelve al stock.
  if v_sess is not null then
    with d as (
      delete from pedidos.cart_holds h where h.session_id = v_sess
      returning h.product_id, h.qty
    ), sv as (
      select d.product_id, sum(d.qty)::int as q from d group by d.product_id
    )
    update pedidos.products pp set stock = pp.stock + sv.q
      from sv where pp.id = sv.product_id;
  end if;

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
