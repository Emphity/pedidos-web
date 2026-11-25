import postgres from "postgres";

// Conexión de administración para los scripts (migraciones, seed).
// Usa DATABASE_ADMIN_URL si existe y, si no, DATABASE_URL.
export function connectAdmin(): postgres.Sql {
  const url = process.env.DATABASE_ADMIN_URL ?? process.env.DATABASE_URL;
  if (!url) {
    console.error(
      "Falta DATABASE_ADMIN_URL (o DATABASE_URL). Copiá .env.example a .env y completalo.",
    );
    process.exit(1);
  }
  const host = new URL(url).hostname;
  const local = host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  return postgres(url, {
    max: 1,
    prepare: false,
    ssl: local ? false : "require",
    onnotice: () => {},
    connect_timeout: 20,
    // Igual que src/lib/db.ts: bigint (ids de pedidos) como number.
    types: {
      bigint: {
        to: 20,
        from: [20],
        serialize: (value: number) => String(value),
        parse: (value: string) => Number(value),
      },
    },
  });
}
