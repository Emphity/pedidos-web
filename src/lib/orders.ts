import "server-only";
import { eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "./db";
import { orders, orderItems, products } from "./schema";
import { randomCode } from "./codes";
import { TABLE_NUMBERS, TABLE_SECTIONS } from "./config";
import type { PanelItem, PanelOrder } from "./types";

export const placeOrderSchema = z.object({
  customer: z.string().trim().min(1, "Ingresá tu nombre").max(60),
  tableSection: z.enum(TABLE_SECTIONS),
  tableNumber: z.enum(TABLE_NUMBERS, {
    message: "Elegí el número de mesa",
  }),
  payment: z.enum(["efectivo", "transferencia"]),
  lines: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        qty: z.number().int().min(1).max(50),
        options: z.record(z.string(), z.boolean()).default({}),
      }),
    )
    .min(1, "Elegí al menos un producto")
    .max(30),
});

export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;

export type PlacedOrder = { code: string; id: number };

export function createOrder(input: PlaceOrderInput): PlacedOrder {
  return db.transaction((runningTx) => {
    const productIds = [...new Set(input.lines.map((l) => l.productId))];
    const catalog = runningTx
      .select()
      .from(products)
      .where(inArray(products.id, productIds))
      .all();

    const missing = productIds.filter((id) => !catalog.some((p) => p.id === id));
    if (missing.length > 0) {
      throw new Error("Hay productos que ya no están en la carta");
    }

    const unavailable = catalog.filter((p) => !p.available || p.stock <= 0);
    if (unavailable.length > 0) {
      throw new Error(
        `Lo sentimos, se agotó: ${unavailable.map((p) => p.name).join(", ")}`,
      );
    }

    const needed = new Map<number, number>();
    for (const line of input.lines) {
      needed.set(line.productId, (needed.get(line.productId) ?? 0) + line.qty);
    }
    const exceeded = catalog.filter((p) => p.stock < (needed.get(p.id) ?? 0));
    if (exceeded.length > 0) {
      throw new Error(
        `Solo queda(n) ${exceeded
          .map((p) => `${p.name} (${p.stock})`)
          .join(", ")}`,
      );
    }

    for (const product of catalog) {
      const qty = needed.get(product.id) ?? 0;
      if (qty > 0) {
        runningTx
          .update(products)
          .set({ stock: product.stock - qty })
          .where(eq(products.id, product.id))
          .run();
      }
    }

    let code = "";
    for (let attempt = 0; attempt < 50; attempt++) {
      const candidate = randomCode();
      const exists = runningTx
        .select({ id: orders.id })
        .from(orders)
        .where(eq(orders.code, candidate))
        .get();
      if (!exists) {
        code = candidate;
        break;
      }
    }
    if (!code) throw new Error("No se pudo generar el código del pedido");

    const inserted = runningTx
      .insert(orders)
      .values({
        code,
        customer: input.customer,
        tableSection: input.tableSection,
          tableNumber: input.tableNumber,
          payment: input.payment,
      })
      .returning()
      .get();

    runningTx
      .insert(orderItems)
      .values(
        input.lines.map((line) => {
          const product = catalog.find((p) => p.id === line.productId)!;
          const known = new Set(product.toppings);
          const options = Object.fromEntries(
            Object.entries(line.options ?? {}).filter(([key]) => known.has(key)),
          );
          return {
            orderId: inserted.id,
            productId: line.productId,
            productName: product.name,
            unitPrice: product.price,
            qty: line.qty,
            options,
          };
        }),
      )
      .run();

    return { code: inserted.code, id: inserted.id };
  });
}

export function listCatalog() {
  return db
    .select()
    .from(products)
    .orderBy(products.available, products.id)
    .all();
}

export function listPanelOrders(): {
  pending: PanelOrder[];
  delivered: PanelOrder[];
  cancelled: PanelOrder[];
} {
  const allOrders = db.select().from(orders).all();
  if (allOrders.length === 0) {
    return { pending: [], delivered: [], cancelled: [] };
  }
  const allItems = db.select().from(orderItems).all();

  const itemsByOrder = new Map<number, PanelItem[]>();
  for (const item of allItems) {
    const list = itemsByOrder.get(item.orderId) ?? [];
    list.push({
      id: item.id,
      productName: item.productName,
      unitPrice: item.unitPrice,
      qty: item.qty,
      deliveredQty: item.deliveredQty,
      options: item.options ?? {},
    });
    itemsByOrder.set(item.orderId, list);
  }

  const pending: PanelOrder[] = [];
  const delivered: PanelOrder[] = [];
  const cancelled: PanelOrder[] = [];
  for (const order of [...allOrders].reverse()) {
    const items = itemsByOrder.get(order.id) ?? [];
    const totalOrdered = items.reduce((sum, i) => sum + i.qty * i.unitPrice, 0);
    const totalDelivered = items.reduce(
      (sum, i) => sum + i.deliveredQty * i.unitPrice,
      0,
    );
    const panel: PanelOrder = {
      id: order.id,
      code: order.code,
      customer: order.customer,
      tableSection: order.tableSection,
      tableNumber: order.tableNumber,
      payment: order.payment,
      cancelled: order.cancelled,
      items,
      totalOrdered,
      totalDelivered,
      fullyDelivered: totalOrdered > 0 && totalDelivered === totalOrdered,
    };
    if (order.cancelled) cancelled.push(panel);
    else if (panel.fullyDelivered) delivered.push(panel);
    else pending.push(panel);
  }
  return { pending, delivered, cancelled };
}

export function deliverUnit(itemId: number): void {
  db.transaction((runningTx) => {
    const item = runningTx
      .select()
      .from(orderItems)
      .where(eq(orderItems.id, itemId))
      .get();
    if (!item) throw new Error("Ítem inexistente");
    const order = runningTx
      .select()
      .from(orders)
      .where(eq(orders.id, item.orderId))
      .get();
    if (!order || order.cancelled) {
      throw new Error("El pedido fue cancelado");
    }
    if (item.deliveredQty >= item.qty) {
      throw new Error("La línea ya está completa");
    }
    runningTx
      .update(orderItems)
      .set({ deliveredQty: item.deliveredQty + 1 })
      .where(eq(orderItems.id, itemId))
      .run();
  });
}

export function deliverWholeOrder(orderId: number): void {
  db.transaction((runningTx) => {
    const order = runningTx
      .select()
      .from(orders)
      .where(eq(orders.id, orderId))
      .get();
    if (!order) throw new Error("Pedido inexistente");
    if (order.cancelled) throw new Error("El pedido ya está cancelado");
    runningTx
      .update(orderItems)
      .set({ deliveredQty: sql`${orderItems.qty}` })
      .where(eq(orderItems.orderId, orderId))
      .run();
  });
}

export function cancelOrder(orderId: number): void {
  db.transaction((runningTx) => {
    const order = runningTx
      .select()
      .from(orders)
      .where(eq(orders.id, orderId))
      .get();
    if (!order) throw new Error("Pedido inexistente");
    if (order.cancelled) throw new Error("El pedido ya está cancelado");
    const items = runningTx
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId))
      .all();
    const pendingUnits = items.reduce(
      (sum, item) => sum + (item.qty - item.deliveredQty),
      0,
    );
    if (pendingUnits === 0) {
      throw new Error("El pedido ya está completamente entregado");
    }
    for (const item of items) {
      const pending = item.qty - item.deliveredQty;
      if (pending > 0) {
        const product = runningTx
          .select()
          .from(products)
          .where(eq(products.id, item.productId))
          .get();
        if (product) {
          runningTx
            .update(products)
            .set({ stock: product.stock + pending })
            .where(eq(products.id, item.productId))
            .run();
        }
      }
    }
    runningTx
      .update(orders)
      .set({ cancelled: true })
      .where(eq(orders.id, orderId))
      .run();
  });
}

export function getActiveCodeStates(codes: string[]): Record<string, boolean> {
  const clean = codes
    .map((code) => code.trim().toUpperCase())
    .filter((code) => /^[A-Z0-9]{1,10}$/.test(code));
  const result: Record<string, boolean> = {};
  if (clean.length === 0) return result;

  const rows = db
    .select()
    .from(orders)
    .where(inArray(orders.code, clean))
    .all();
  for (const order of rows) {
    const totals = db
      .select({
        qty: sql<number>`coalesce(sum(${orderItems.qty}), 0)`,
        delivered: sql<number>`coalesce(sum(${orderItems.deliveredQty}), 0)`,
      })
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id))
      .get();
    const fullyDelivered =
      (totals?.qty ?? 0) > 0 && totals?.delivered === totals?.qty;
    result[order.code] = !order.cancelled && !fullyDelivered;
  }
  return result;
}
