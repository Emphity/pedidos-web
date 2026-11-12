import Database from "better-sqlite3";
import path from "node:path";
import fs from "node:fs";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

const DB_PATH =
  process.env.DB_PATH ?? path.join(process.cwd(), "data", "pedidos.db");

function openDb() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const sqlite = new Database(DB_PATH);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price INTEGER NOT NULL,
      category TEXT NOT NULL DEFAULT 'comida',
      toppings TEXT NOT NULL DEFAULT '[]',
      stock INTEGER NOT NULL DEFAULT 0,
      available INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      payment TEXT NOT NULL CHECK (payment IN ('efectivo','transferencia')),
      paid INTEGER NOT NULL DEFAULT 0,
      cancelled INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id),
      product_id INTEGER NOT NULL REFERENCES products(id),
      product_name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'comida',
      unit_price INTEGER NOT NULL,
      qty INTEGER NOT NULL,
      ready INTEGER NOT NULL DEFAULT 0,
      started INTEGER NOT NULL DEFAULT 0,
      delivered_qty INTEGER NOT NULL DEFAULT 0,
      options TEXT NOT NULL DEFAULT '{}'
    );
  `);
  const orderColumns = sqlite
    .pragma("table_info(orders)") as Array<{ name: string }>;
  const hasLegacyColumns = orderColumns.some((column) =>
    ["source", "table_number", "customer", "cups", "started"].includes(
      column.name,
    ),
  );
  if (hasLegacyColumns) {
    // migración: quitar las columnas source, table_section/table_number,
    // customer y started (rebuild, SQLite no las puede soltar directamente
    // por el CHECK legacy). Con FKs pausadas porque order_items referencia
    // a orders.
    const paidColumn = orderColumns.some((c) => c.name === "paid") ? "paid," : "";
    sqlite.pragma("foreign_keys = OFF");
    sqlite.exec(`
      BEGIN;
      CREATE TABLE orders_mig (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        payment TEXT NOT NULL CHECK (payment IN ('efectivo','transferencia')),
        paid INTEGER NOT NULL DEFAULT 0,
        cancelled INTEGER NOT NULL DEFAULT 0
      );
      INSERT INTO orders_mig (id, code, payment, ${paidColumn}cancelled)
        SELECT id, code, payment, ${paidColumn}cancelled FROM orders;
      DROP TABLE orders;
      ALTER TABLE orders_mig RENAME TO orders;
      COMMIT;
    `);
    sqlite.pragma("foreign_keys = ON");
  }

  // migraciones incrementales: agregar columnas que falten en bases viejas
  const addColumn = (
    table: string,
    column: string,
    definition: string,
  ): void => {
    const columns = sqlite.pragma(`table_info(${table})`) as Array<{
      name: string;
    }>;
    if (!columns.some((c) => c.name === column)) {
      try {
        sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
      } catch {
        // otro proceso pudo agregarla en simultáneo: es la misma migración
      }
    }
  };
  addColumn("orders", "paid", "INTEGER NOT NULL DEFAULT 0");
  addColumn("products", "category", "TEXT NOT NULL DEFAULT 'comida'");
  addColumn("order_items", "category", "TEXT NOT NULL DEFAULT 'comida'");
  addColumn("order_items", "ready", "INTEGER NOT NULL DEFAULT 0");
  addColumn("order_items", "started", "INTEGER NOT NULL DEFAULT 0");
  return sqlite;
}

declare global {
   
  var __pedidosDb: ReturnType<typeof openDb> | undefined;
}


const sqlite = globalThis.__pedidosDb ?? openDb();
if (process.env.NODE_ENV !== "production") {
  globalThis.__pedidosDb = sqlite;
}

export const db = drizzle(sqlite, { schema });
