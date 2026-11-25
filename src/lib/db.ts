import "server-only";
import postgres from "postgres";

// Cliente Postgres (Supabase) perezoso: no se conecta al importar el módulo,
// así `next build` no necesita base. Un singleton en globalThis evita abrir
// conexiones de más con el hot reload en desarrollo.

export type Sql = postgres.Sql;

const globalForDb = globalThis as unknown as { __pedidosSql?: Sql };

function isLocalUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  } catch {
    return false;
  }
}

function createClient(): Sql {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "Falta DATABASE_URL. Copiá .env.example a .env y completá la cadena de conexión de Supabase.",
    );
  }
  return postgres(url, {
    max: 5,
    prepare: false, // compatible con el pooler de Supabase
    ssl: isLocalUrl(url) ? false : "require",
    // Sin idle_timeout: la base está lejos (~240 ms por ida y vuelta) y abrir una
    // conexión cuesta ~2 s, así que se mantienen vivas. Se renuevan cada ~40 min.
    max_lifetime: 60 * 40,
    connect_timeout: 15,
    onnotice: () => {},
    connection: { application_name: "pedidos-web" },
    types: {
      // bigint (ids de pedidos, count(*)) como number: entran de sobra en 2^53
      bigint: {
        to: 20,
        from: [20],
        serialize: (value: number) => String(value),
        parse: (value: string) => Number(value),
      },
    },
  });
}

export function getSql(): Sql {
  return (globalForDb.__pedidosSql ??= createClient());
}

// `sql` se usa como `sql\`select ...\``; recién se conecta al primer uso.
export const sql: Sql = new Proxy(function () {} as unknown as Sql, {
  apply: (_target, _thisArg, args) =>
    Reflect.apply(getSql() as unknown as (...a: unknown[]) => unknown, getSql(), args),
  get: (_target, prop) => {
    const client = getSql();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

// Abre una transacción y deja el nombre de quien actúa disponible para el
// trigger de auditoría (`pedidos.actor`, solo dentro de la transacción).
export async function withActor<T>(
  actor: string,
  fn: (tx: Sql) => Promise<T>,
): Promise<T> {
  const result = await getSql().begin(async (tx) => {
    await tx`select set_config('pedidos.actor', ${actor}, true)`;
    return fn(tx as unknown as Sql);
  });
  return result as T;
}
