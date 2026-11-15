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
