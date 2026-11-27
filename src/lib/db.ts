import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { PrismaClient } from "@/generated/prisma/client";

// Acceso a la base (Supabase) con Prisma. El cliente es perezoso y vive en
// globalThis: no se conecta al importar (así `next build` no necesita base) y
// el hot reload de desarrollo no abre conexiones de más.
//
// Conexiones: la app usa un pool de pg propio que Prisma comparte.
// El pooler de Supabase tiene dos modos en el mismo host:
//   - sesión (5432): cada conexión ocupa una de la base todo el tiempo; tope
//     de ~15 en TOTAL sumando todas las instancias. Con la base a ~240 ms y
//     pg haciendo una consulta por vez por conexión, en un pico de 200
//     pedidos el último esperaba ~12 s.
//   - transacción (6543): la conexión de la base se ocupa solo lo que dura
//     cada consulta (milisegundos), así que la app puede abrir muchas más.
//     Medido: 200 consultas en 1,3 s con 40 conexiones (6 s con 8).
// Por eso, si DATABASE_URL apunta al pooler en 5432, las consultas de la app
// van por 6543 (salvo DB_POOL_MODE=session). LISTEN sigue por 5432.
// DB_POOL_MAX ajusta el tamaño del pool (default 30 en transacción, 8 en sesión).

const globalForDb = globalThis as unknown as {
  __pedidosPrisma?: PrismaClient;
  __pedidosPool?: pg.Pool;
};

export function isLocalUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return ["localhost", "127.0.0.1", "::1", "[::1]"].includes(host);
  } catch {
    return false;
  }
}

function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "Falta DATABASE_URL. Copiá .env.example a .env y completá la cadena de conexión de Supabase.",
    );
  }
  return url;
}

// SSL como antes ("require"): cifrado, sin validar la CA de Supabase.
export function pgConfig(url: string, max: number): pg.PoolConfig {
  return {
    connectionString: url,
    max,
    ssl: isLocalUrl(url) ? false : { rejectUnauthorized: false },
    // La base está lejos (~240 ms por ida y vuelta) y abrir una conexión
    // cuesta ~2 s: se mantienen vivas y se renuevan cada ~40 min.
    idleTimeoutMillis: 0,
    maxLifetimeSeconds: 60 * 40,
    connectionTimeoutMillis: 15_000,
    application_name: "pedidos-web",
  };
}

// URL para las consultas de la app: modo transacción si es el pooler de Supabase.
export function appUrl(): { url: string; transactionMode: boolean } {
  const url = new URL(databaseUrl());
  const pooler = url.hostname.endsWith("pooler.supabase.com");
  // url.port es "" cuando la URL no lo escribe: para Postgres eso es 5432.
  const port = url.port || "5432";
  if (pooler && port === "5432" && process.env.DB_POOL_MODE !== "session") url.port = "6543";
  return { url: url.toString(), transactionMode: pooler && url.port === "6543" };
}

function createClient(): PrismaClient {
  const { url, transactionMode } = appUrl();
  const max = Math.max(1, Number(process.env.DB_POOL_MAX) || (transactionMode ? 30 : 8));
  const pool = (globalForDb.__pedidosPool ??= new pg.Pool(pgConfig(url, max)));
  pool.on("error", (error) => {
    // Una conexión ociosa que se cae no debe tirar abajo el servidor.
    console.error("[db] conexión perdida:", error.message);
  });
  return new PrismaClient({ adapter: new PrismaPg(pool) });
}

export function getPrisma(): PrismaClient {
  return (globalForDb.__pedidosPrisma ??= createClient());
}

// `prisma.products.findMany(...)`; recién se conecta al primer uso.
export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get: (_target, prop) => {
    const client = getPrisma();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

// Conexión aparte para LISTEN (Prisma no lo soporta). LISTEN necesita el modo
// sesión: si DATABASE_URL apunta al pooler en modo transacción (6543), se usa
// el 5432 del mismo host.
export function listenUrl(): string {
  const url = new URL(process.env.DATABASE_LISTEN_URL ?? databaseUrl());
  if (url.hostname.endsWith("pooler.supabase.com") && url.port === "6543") url.port = "5432";
  return url.toString();
}

// Cierra todo (scripts).
export async function disconnectDb(): Promise<void> {
  await globalForDb.__pedidosPrisma?.$disconnect();
  await globalForDb.__pedidosPool?.end();
  globalForDb.__pedidosPrisma = undefined;
  globalForDb.__pedidosPool = undefined;
}
