import pg from "pg";

// Conexión de administración para los scripts (migraciones, seed).
// Usa DATABASE_ADMIN_URL si existe y, si no, DATABASE_URL.
// Cliente `pg` directo: las migraciones tienen varias sentencias por archivo y
// eso solo anda con el protocolo simple (`client.query(texto)` sin parámetros).
export async function connectAdmin(): Promise<pg.Client> {
  const url = process.env.DATABASE_ADMIN_URL ?? process.env.DATABASE_URL;
  if (!url) {
    console.error(
      "Falta DATABASE_ADMIN_URL (o DATABASE_URL). Copiá .env.example a .env y completalo.",
    );
    process.exit(1);
  }
  const host = new URL(url).hostname;
  const local = host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  const client = new pg.Client({
    connectionString: url,
    // Igual que src/lib/db.ts: cifrado sin validar la CA de Supabase.
    ssl: local ? false : { rejectUnauthorized: false },
    connectionTimeoutMillis: 20_000,
    application_name: "pedidos-web-admin",
  });
  // Los avisos (NOTICE) de las migraciones no hacen falta.
  client.on("notice", () => {});
  await client.connect();
  return client;
}
