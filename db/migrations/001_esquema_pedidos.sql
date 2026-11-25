-- =====================================================================
-- Pedidos — esquema completo en Postgres (Supabase)
-- Idempotente: se puede correr varias veces sin romper nada.
-- Todo vive en el schema "pedidos", que NO está expuesto por la API REST
-- de Supabase: solo el servidor de Next.js (rol pedidos_app) lo toca.
-- =====================================================================

create extension if not exists pgcrypto;

create schema if not exists pedidos;

-- ---------------------------------------------------------------------
-- Roles de base de datos
--   pedidos_app : rol con el que se conecta la app (mínimo privilegio).
--                 La contraseña la pone scripts/db-migrate.ts desde
--                 PEDIDOS_APP_PASSWORD (si está definida).
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'pedidos_app') then
    create role pedidos_app nologin;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where n.nspname = 'pedidos' and t.typname = 'categoria') then
    create type pedidos.categoria as enum ('comida', 'bebida');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where n.nspname = 'pedidos' and t.typname = 'medio_pago') then
    create type pedidos.medio_pago as enum ('efectivo', 'transferencia');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where n.nspname = 'pedidos' and t.typname = 'estado_pedido') then
    -- pendiente_pago : recién creado, espera que finanzas verifique el pago
    -- rechazado      : finanzas no encontró la transferencia / no pagó
    -- en_cola        : pago aceptado, en la pantalla de cocina "por tomar"
    -- en_preparacion : alguien de la cocina lo tomó (claimed_by)
    -- listo          : salió de la cocina, se avisa al celular con el número
    -- entregado      : retirado en el mostrador
    -- cancelado      : anulado (devuelve stock)
    create type pedidos.estado_pedido as enum (
      'pendiente_pago', 'rechazado', 'en_cola', 'en_preparacion',
      'listo', 'entregado', 'cancelado'
    );
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where n.nspname = 'pedidos' and t.typname = 'rol_staff') then
    create type pedidos.rol_staff as enum ('admin', 'finanzas', 'cocina', 'mostrador');
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Usuarios del staff (los clientes NO tienen cuenta)
-- ---------------------------------------------------------------------
create table if not exists pedidos.staff_users (
  id          serial primary key,
  name        text not null,
  role        pedidos.rol_staff not null,
  pin_hash    text not null,            -- scrypt: "salt_hex:hash_hex"
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (name, role)
);

-- ---------------------------------------------------------------------
-- Carta
--   ingredients : vienen incluidos; el cliente puede sacarlos ("sin cebolla")
--   extras      : opcionales; el cliente puede agregarlos ("con cheddar")
-- ---------------------------------------------------------------------
create table if not exists pedidos.products (
  id           serial primary key,
  name         text not null,
  description  text not null default '',
  price        integer not null check (price >= 0),       -- pesos enteros
  category     pedidos.categoria not null default 'comida',
  ingredients  text[] not null default '{}',
  extras       text[] not null default '{}',
  stock        integer not null default 0 check (stock >= 0),
  available    boolean not null default true,
  sort         integer not null default 0,
  created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Pedidos
--   number : número corto y correlativo que se canta en el mostrador
--   token  : secreto que guarda el celular para seguir SU pedido
-- ---------------------------------------------------------------------
create sequence if not exists pedidos.order_number_seq start 1;

create table if not exists pedidos.orders (
  id                bigserial primary key,
  number            integer not null unique default nextval('pedidos.order_number_seq'),
  token             uuid not null unique default gen_random_uuid(),
  table_label       text,
  customer_name     text not null check (length(trim(customer_name)) between 1 and 60),
  payment           pedidos.medio_pago not null,
  transfer_name     text check (transfer_name is null or length(trim(transfer_name)) between 1 and 80),
  total             integer not null default 0 check (total >= 0),
  status            pedidos.estado_pedido not null default 'pendiente_pago',
  verified_by       text,
  rejection_reason  text,
  claimed_by        text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  paid_at           timestamptz,
  claimed_at        timestamptz,
  ready_at          timestamptz,
  delivered_at      timestamptz,
  cancelled_at      timestamptz,
  constraint transferencia_con_titular
    check (payment <> 'transferencia' or transfer_name is not null),
  constraint en_preparacion_con_responsable
    check (status <> 'en_preparacion' or claimed_by is not null)
);

alter sequence pedidos.order_number_seq owned by pedidos.orders.number;

create index if not exists orders_status_idx on pedidos.orders (status, created_at);

create table if not exists pedidos.order_items (
  id            bigserial primary key,
  order_id      bigint not null references pedidos.orders(id) on delete cascade,
  product_id    integer not null references pedidos.products(id),
  product_name  text not null,
  category      pedidos.categoria not null,
  unit_price    integer not null check (unit_price >= 0),
  qty           integer not null check (qty between 1 and 50),
  removed       text[] not null default '{}',   -- ingredientes que pidió sacar
  added         text[] not null default '{}',   -- extras que pidió agregar
  notes         text not null default '' check (length(notes) <= 140)
);

create index if not exists order_items_order_idx on pedidos.order_items (order_id);

-- Historial de cambios de estado (auditoría)
create table if not exists pedidos.order_events (
  id           bigserial primary key,
  order_id     bigint not null references pedidos.orders(id) on delete cascade,
  from_status  pedidos.estado_pedido,
  to_status    pedidos.estado_pedido not null,
  actor        text,
  created_at   timestamptz not null default now()
);

create index if not exists order_events_order_idx on pedidos.order_events (order_id);

-- ---------------------------------------------------------------------
-- Máquina de estados: la base rechaza transiciones inválidas aunque la
-- app tenga un bug. También sella las marcas de tiempo y avisa por
-- NOTIFY para que las pantallas se actualicen en vivo.
-- ---------------------------------------------------------------------
create or replace function pedidos.transicion_valida(
  desde pedidos.estado_pedido, hacia pedidos.estado_pedido
) returns boolean language sql immutable as $$
  select case desde
    when 'pendiente_pago' then hacia in ('en_cola', 'rechazado', 'cancelado')
    when 'rechazado'      then hacia in ('pendiente_pago', 'cancelado')
    when 'en_cola'        then hacia in ('en_preparacion', 'cancelado')
    when 'en_preparacion' then hacia in ('en_cola', 'listo', 'cancelado')
    when 'listo'          then hacia in ('entregado', 'en_preparacion')
    when 'entregado'      then hacia in ('listo')
    else false
  end
$$;

create or replace function pedidos.antes_de_actualizar_pedido()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.status is distinct from old.status then
    if not pedidos.transicion_valida(old.status, new.status) then
      raise exception 'Transición inválida: % → %', old.status, new.status
        using errcode = 'check_violation';
    end if;
    case new.status
      when 'en_cola' then
        if old.status = 'pendiente_pago' then new.paid_at := now(); end if;
        if old.status = 'en_preparacion' then new.claimed_by := null; new.claimed_at := null; end if;
      when 'en_preparacion' then
        if old.status = 'en_cola' then new.claimed_at := now(); end if;
        new.ready_at := null;
      when 'listo' then new.ready_at := coalesce(new.ready_at, now()); new.delivered_at := null;
      when 'entregado' then new.delivered_at := now();
      when 'cancelado' then new.cancelled_at := now();
      when 'pendiente_pago' then new.rejection_reason := null;
      else null;
    end case;
  end if;
  return new;
end $$;

drop trigger if exists orders_antes_update on pedidos.orders;
create trigger orders_antes_update
  before update on pedidos.orders
  for each row execute function pedidos.antes_de_actualizar_pedido();

create or replace function pedidos.despues_de_cambiar_pedido()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    insert into pedidos.order_events (order_id, from_status, to_status, actor)
    values (new.id, null, new.status, 'cliente');
  elsif new.status is distinct from old.status then
    insert into pedidos.order_events (order_id, from_status, to_status, actor)
    values (new.id, old.status, new.status,
            nullif(current_setting('pedidos.actor', true), ''));
  end if;
  perform pg_notify('pedidos_cambios',
    json_build_object('id', new.id, 'number', new.number, 'status', new.status)::text);
  return new;
end $$;

drop trigger if exists orders_despues_cambio on pedidos.orders;
create trigger orders_despues_cambio
  after insert or update on pedidos.orders
  for each row execute function pedidos.despues_de_cambiar_pedido();

-- ---------------------------------------------------------------------
-- Permisos: nadie de la API pública (anon / authenticated) ve el schema.
-- Solo pedidos_app, con lo justo y necesario (sin DELETE).
-- ---------------------------------------------------------------------
revoke all on schema pedidos from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on schema pedidos from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on schema pedidos from authenticated';
  end if;
end $$;

grant usage on schema pedidos to pedidos_app;
grant select on pedidos.staff_users to pedidos_app;
grant select, update on pedidos.products to pedidos_app;
grant select, insert, update on pedidos.orders, pedidos.order_items to pedidos_app;
grant select, insert on pedidos.order_events to pedidos_app;
grant usage, select on all sequences in schema pedidos to pedidos_app;

-- RLS como segunda barrera: solo pedidos_app pasa.
alter table pedidos.staff_users  enable row level security;
alter table pedidos.products     enable row level security;
alter table pedidos.orders       enable row level security;
alter table pedidos.order_items  enable row level security;
alter table pedidos.order_events enable row level security;

drop policy if exists app_todo on pedidos.staff_users;
create policy app_todo on pedidos.staff_users  for all to pedidos_app using (true) with check (true);
drop policy if exists app_todo on pedidos.products;
create policy app_todo on pedidos.products     for all to pedidos_app using (true) with check (true);
drop policy if exists app_todo on pedidos.orders;
create policy app_todo on pedidos.orders       for all to pedidos_app using (true) with check (true);
drop policy if exists app_todo on pedidos.order_items;
create policy app_todo on pedidos.order_items  for all to pedidos_app using (true) with check (true);
drop policy if exists app_todo on pedidos.order_events;
create policy app_todo on pedidos.order_events for all to pedidos_app using (true) with check (true);
