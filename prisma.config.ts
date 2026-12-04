import { defineConfig } from "prisma/config";

// Prisma 7: la conexión se define acá (no en schema.prisma) y el CLI no lee
// .env solo, así que lo cargamos si existe (en el hosting las variables ya
// vienen del entorno).
try {
  process.loadEnvFile(".env");
} catch {
  // sin .env: se usan las variables del entorno
}

// La base es Supabase. El esquema real (funciones, triggers, permisos) vive en
// db/migrations/*.sql y se aplica con `pnpm db:migrate`; schema.prisma se
// regenera leyendo la base con `pnpm db:pull`. No usamos `prisma migrate`.
export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    url: process.env.DATABASE_URL ?? "",
  },
});
