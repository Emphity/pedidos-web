import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { connectAdmin } from "./_connect";

// Aplica db/migrations/*.sql en orden, una sola vez cada una (idempotente).
// Si PEDIDOS_APP_PASSWORD está definida, deja ese password al rol pedidos_app.

const MIGRATIONS_DIR = path.join(process.cwd(), "db", "migrations");

async function main() {
  const client = await connectAdmin();
  try {
    await client.query(`
      create schema if not exists pedidos;
      create table if not exists pedidos.pedidos_migrations (
        name        text primary key,
        applied_at  timestamptz not null default now()
      );
    `);

    const done = new Set(
      (await client.query<{ name: string }>("select name from pedidos.pedidos_migrations")).rows.map(
        (r) => r.name,
      ),
    );
    const files = readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    let applied = 0;
    for (const file of files) {
      if (done.has(file)) {
        console.log(`= ${file} (ya aplicada)`);
        continue;
      }
      const content = readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
      // Cada migración va en su propia transacción (BEGIN/COMMIT explícitos,
      // porque el texto trae varias sentencias y se manda por protocolo simple).
      try {
        await client.query("begin");
        await client.query(content);
        await client.query("insert into pedidos.pedidos_migrations (name) values ($1)", [file]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback").catch(() => {});
        throw error;
      }
      applied++;
      console.log(`+ ${file} aplicada`);
    }
    console.log(applied ? `Listo: ${applied} migración(es) nueva(s).` : "Nada para aplicar.");

    const password = process.env.PEDIDOS_APP_PASSWORD;
    if (password) {
      if (password.includes("\0")) throw new Error("PEDIDOS_APP_PASSWORD tiene un carácter inválido");
      const literal = `'${password.replace(/'/g, "''")}'`;
      await client.query(`alter role pedidos_app login password ${literal}`);
      console.log("Rol pedidos_app: login habilitado y contraseña actualizada.");
    } else {
      console.log("PEDIDOS_APP_PASSWORD no está definida: no se toca la contraseña de pedidos_app.");
    }
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  // Solo el mensaje: el error de pg podría arrastrar la sentencia con la contraseña.
  console.error("La migración falló:", error instanceof Error ? error.message : "error desconocido");
  process.exit(1);
});
