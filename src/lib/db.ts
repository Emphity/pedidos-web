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
      toppings TEXT NOT NULL DEFAULT '[]',
      stock INTEGER NOT NULL DEFAULT 0,
      available INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      customer TEXT NOT NULL,
      table_section TEXT NOT NULL,
      table_number TEXT NOT NULL,
      payment TEXT NOT NULL CHECK (payment IN ('efectivo','transferencia')),
      cancelled INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id),
      product_id INTEGER NOT NULL REFERENCES products(id),
      product_name TEXT NOT NULL,
      unit_price INTEGER NOT NULL,
      qty INTEGER NOT NULL,
      delivered_qty INTEGER NOT NULL DEFAULT 0,
      options TEXT NOT NULL DEFAULT '{}'
    );
  `);
  const orderColumns = sqlite
    .pragma("table_info(orders)") as Array<{ name: string }>;
  if (orderColumns.some((column) => column.name === "source")) {
    // migración: quitar la columna source (rebuild, SQLite no la puede soltar
    // directamente por el CHECK legacy). Con FKs pausadas porque order_items
    // referencia a orders.
    sqlite.pragma("foreign_keys = OFF");
    sqlite.exec(`
      BEGIN;
      CREATE TABLE orders_mig (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        customer TEXT NOT NULL,
        table_section TEXT NOT NULL,
        table_number TEXT NOT NULL,
        payment TEXT NOT NULL CHECK (payment IN ('efectivo','transferencia')),
        cancelled INTEGER NOT NULL DEFAULT 0
      );
      INSERT INTO orders_mig (id, code, customer, table_section, table_number, payment, cancelled)
        SELECT id, code, customer, table_section, table_number, payment, cancelled FROM orders;
      DROP TABLE orders;
      ALTER TABLE orders_mig RENAME TO orders;
      COMMIT;
    `);
    sqlite.pragma("foreign_keys = ON");
  }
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
