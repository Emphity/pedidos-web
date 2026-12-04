-- =====================================================================
-- 005: diferencias de plata en un pedido.
-- Cuando el cliente pagó de más (hay que devolverle) o de menos (hay que
-- cobrarle), finanzas lo registra acá. Queda pendiente hasta que alguien
-- marca que se devolvió / cobró. Así la caja cierra y nada queda en el aire.
--   tipo  'devolver' : le debemos plata al cliente
--         'cobrar'   : el cliente nos debe plata
-- =====================================================================
do $$
begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where n.nspname = 'pedidos' and t.typname = 'tipo_diferencia') then
    create type pedidos.tipo_diferencia as enum ('devolver', 'cobrar');
  end if;
end $$;

create table if not exists pedidos.order_adjustments (
  id           bigint generated always as identity primary key,
  order_id     bigint not null references pedidos.orders(id) on delete cascade,
  kind         pedidos.tipo_diferencia not null,
  amount       integer not null check (amount between 1 and 1000000),   -- pesos enteros
  payment      pedidos.medio_pago not null,     -- cómo se devuelve / cobra
  reason       text not null default '' check (length(reason) <= 140),
  created_by   text not null,
  created_at   timestamptz not null default now(),
  settled_by   text,
  settled_at   timestamptz,
  check ((settled_at is null) = (settled_by is null))
);

create index if not exists order_adjustments_order_idx on pedidos.order_adjustments (order_id);
create index if not exists order_adjustments_pending_idx
  on pedidos.order_adjustments (created_at) where settled_at is null;

alter table pedidos.order_adjustments enable row level security;
drop policy if exists app_todo on pedidos.order_adjustments;
create policy app_todo on pedidos.order_adjustments for all to pedidos_app using (true) with check (true);
grant select, insert, update on pedidos.order_adjustments to pedidos_app;

-- El panel de admin crea productos y maneja los accesos del staff.
grant insert on pedidos.products to pedidos_app;
grant insert, update on pedidos.staff_users to pedidos_app;
grant usage on all sequences in schema pedidos to pedidos_app;
