-- 003: orders.token vuelve a ser uuid.
--
-- En la base de Supabase la columna había quedado como text (con default
-- gen_random_uuid()::text), distinto de lo que declara 001. El código compara
-- con o.token::text, así que funciona con cualquiera de los dos tipos; esta
-- migración solo deja la base igual que el repo. Es idempotente: si ya es uuid,
-- no hace nada.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'pedidos' and table_name = 'orders'
      and column_name = 'token' and data_type <> 'uuid'
  ) then
    alter table pedidos.orders alter column token drop default;
    alter table pedidos.orders alter column token type uuid using token::uuid;
    alter table pedidos.orders alter column token set default gen_random_uuid();
  end if;
end
$$;
