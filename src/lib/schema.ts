import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const products = sqliteTable("products", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  price: integer("price").notNull(),
  category: text("category", { enum: ["comida", "bebida"] })
    .notNull()
    .default("comida"),
  toppings: text("toppings", { mode: "json" })
    .$type<string[]>()
    .notNull()
    .default([]),
  stock: integer("stock").notNull().default(0),
  available: integer("available", { mode: "boolean" }).notNull().default(true),
});

export const orders = sqliteTable("orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(),
  payment: text("payment", { enum: ["efectivo", "transferencia"] }).notNull(),
  paid: integer("paid", { mode: "boolean" }).notNull().default(false),
  cancelled: integer("cancelled", { mode: "boolean" }).notNull().default(false),
});

export const orderItems = sqliteTable("order_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("order_id")
    .notNull()
    .references(() => orders.id),
  productId: integer("product_id")
    .notNull()
    .references(() => products.id),
  productName: text("product_name").notNull(),
  category: text("category", { enum: ["comida", "bebida"] })
    .notNull()
    .default("comida"),
  unitPrice: integer("unit_price").notNull(),
  qty: integer("qty").notNull(),
  ready: integer("ready", { mode: "boolean" }).notNull().default(false),
  started: integer("started", { mode: "boolean" }).notNull().default(false),
  deliveredQty: integer("delivered_qty").notNull().default(0),
  options: text("options", { mode: "json" })
    .$type<Record<string, boolean>>()
    .notNull()
    .default({}),
});

export type Product = typeof products.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type OrderItem = typeof orderItems.$inferSelect;
