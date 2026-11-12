import "server-only";
import { eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "./db";
import { orders, orderItems, products } from "./schema";
import { randomCode } from "./codes";
import { lineLabel } from "./format";
import type {
  ClientOrderState,
  PanelItem,
  PanelLine,
  PanelOrder,
} from "./types";

export const placeOrderSchema = z.object({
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
            category: product.category,
            unitPrice: product.price,
            qty: line.qty,
            ready: product.category === "bebida",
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
  unpaid: PanelOrder[];
  waiting: PanelOrder[];
  preparing: PanelOrder[];
  ready: PanelOrder[];
  delivered: PanelOrder[];
  cancelled: PanelOrder[];
} {
  const buckets = {
    unpaid: [] as PanelOrder[],
    waiting: [] as PanelOrder[],
    preparing: [] as PanelOrder[],
    ready: [] as PanelOrder[],
    delivered: [] as PanelOrder[],
    cancelled: [] as PanelOrder[],
  };
  const allOrders = db.select().from(orders).all();
  if (allOrders.length === 0) return buckets;
  const allItems = db.select().from(orderItems).all();

  const itemsByOrder = new Map<number, PanelItem[]>();
  for (const item of allItems) {
    const list = itemsByOrder.get(item.orderId) ?? [];
    list.push({
      id: item.id,
      orderId: item.orderId,
      productName: item.productName,
      category: item.category,
      unitPrice: item.unitPrice,
      qty: item.qty,
      ready: item.ready,
      started: item.started,
      deliveredQty: item.deliveredQty,
      options: item.options ?? {},
    });
    itemsByOrder.set(item.orderId, list);
  }

  for (const order of allOrders) {
    const items = itemsByOrder.get(order.id) ?? [];
    const totalOrdered = items.reduce((sum, i) => sum + i.qty * i.unitPrice, 0);
    const totalDelivered = items.reduce(
      (sum, i) => sum + i.deliveredQty * i.unitPrice,
      0,
    );
    const comidaItems = items.filter((i) => i.category === "comida");
    const fullyReady = comidaItems.every((i) => i.ready);
    const anyStarted = comidaItems.some((i) => i.started);
    const panel: PanelOrder = {
      id: order.id,
      code: order.code,
      payment: order.payment,
      paid: order.paid,
      cancelled: order.cancelled,
      items,
      totalOrdered,
      totalDelivered,
      fullyDelivered: totalOrdered > 0 && totalDelivered === totalOrdered,
      fullyReady,
    };
    // Por cobrar → En espera → En preparación → Para retirar → Entregado.
    // Se arranca a preparar línea por línea; sin líneas de comida (solo
    // bebidas) el pedido pasa directo a Para retirar cuando está pagado.
    if (order.cancelled) buckets.cancelled.push(panel);
    else if (panel.fullyDelivered) buckets.delivered.push(panel);
    else if (!order.paid) buckets.unpaid.push(panel);
    else if (!fullyReady && !anyStarted) buckets.waiting.push(panel);
    else if (!fullyReady) buckets.preparing.push(panel);
    else buckets.ready.push(panel);
  }
  return buckets;
}

export function listPanelLines(): {
  waiting: PanelLine[];
  preparing: PanelLine[];
  ready: PanelLine[];
} {
  const buckets = {
    waiting: [] as PanelLine[],
    preparing: [] as PanelLine[],
    ready: [] as PanelLine[],
  };

  const allOrders = db.select().from(orders).all();
  if (allOrders.length === 0) return buckets;
  const allItems = db.select().from(orderItems).all();

  // Crear mapa de orderId -> code
  const orderCodes = new Map<number, string>();
  for (const order of allOrders) {
    orderCodes.set(order.id, order.code);
  }

  // Solo considerar pedidos pagados, no cancelados y no completamente entregados
  const paidOrders = allOrders.filter((o) => o.paid && !o.cancelled);
  const paidOrderIds = new Set(paidOrders.map((o) => o.id));

  for (const item of allItems) {
    if (!paidOrderIds.has(item.orderId)) continue;
    if (item.deliveredQty >= item.qty) continue;

    const line: PanelLine = {
      id: item.id,
      orderId: item.orderId,
      orderCode: orderCodes.get(item.orderId) ?? "",
      productName: item.productName,
      category: item.category,
      qty: item.qty,
      ready: item.ready,
      started: item.started,
      deliveredQty: item.deliveredQty,
      options: item.options ?? {},
    };

    // Las bebidas van directo a "Listo" (no pasan por cocina)
    if (item.category === "bebida") {
      buckets.ready.push(line);
    } else if (item.ready) {
      buckets.ready.push(line);
    } else if (item.started) {
      buckets.preparing.push(line);
    } else {
      buckets.waiting.push(line);
    }
  }

  return buckets;
}

export function confirmPayment(orderId: number): void {
  db.transaction((runningTx) => {
    const order = runningTx
      .select()
      .from(orders)
      .where(eq(orders.id, orderId))
      .get();
    if (!order) throw new Error("Pedido inexistente");
    if (order.cancelled) throw new Error("El pedido fue cancelado");
    if (order.paid) return;
    runningTx
      .update(orders)
      .set({ paid: true })
      .where(eq(orders.id, orderId))
      .run();
  });
}

export function startItemPreparing(itemId: number): void {
  db.transaction((runningTx) => {
    const item = runningTx
      .select()
      .from(orderItems)
      .where(eq(orderItems.id, itemId))
      .get();
    if (!item) throw new Error("Ítem inexistente");
    if (item.category !== "comida") {
      throw new Error("Las bebidas no pasan por la cocina");
    }
    if (item.ready) {
      throw new Error("El ítem ya está listo");
    }
    if (item.started) return;
    const order = runningTx
      .select()
      .from(orders)
      .where(eq(orders.id, item.orderId))
      .get();
    if (!order || order.cancelled) {
      throw new Error("El pedido fue cancelado");
    }
    if (!order.paid) {
      throw new Error("Confirmá el pago antes de empezar a preparar");
    }
    runningTx
      .update(orderItems)
      .set({ started: true })
      .where(eq(orderItems.id, itemId))
      .run();
  });
}

export function markItemReady(itemId: number): void {
  db.transaction((runningTx) => {
    const item = runningTx
      .select()
      .from(orderItems)
      .where(eq(orderItems.id, itemId))
      .get();
    if (!item) throw new Error("Ítem inexistente");
    if (item.category !== "comida") {
      throw new Error("Las bebidas no pasan por la cocina");
    }
    if (item.ready) return;
    if (!item.started) {
      throw new Error("El ítem todavía no empezó a prepararse");
    }
    const order = runningTx
      .select()
      .from(orders)
      .where(eq(orders.id, item.orderId))
      .get();
    if (!order || order.cancelled) {
      throw new Error("El pedido fue cancelado");
    }
    if (!order.paid) {
      throw new Error("El pedido todavía no está pagado");
    }
    runningTx
      .update(orderItems)
      .set({ ready: true })
      .where(eq(orderItems.id, itemId))
      .run();
  });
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
    if (!order.paid) {
      throw new Error("El pedido todavía no está pagado");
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
    if (!order.paid) throw new Error("El pedido todavía no está pagado");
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

export function getOrderStates(
  codes: string[],
): Record<string, ClientOrderState> {
  const clean = codes
    .map((code) => code.trim().toUpperCase())
    .filter((code) => /^[A-Z0-9]{1,10}$/.test(code));
  const result: Record<string, ClientOrderState> = {};
  if (clean.length === 0) return result;

  const rows = db
    .select()
    .from(orders)
    .where(inArray(orders.code, clean))
    .all();
  for (const order of rows) {
    const items = db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id))
      .all();

    const readyItems: string[] = [];
    const preparingItems: string[] = [];
    let fullyReady = true;
    let started = false;
    for (const item of items) {
      const remaining = item.qty - item.deliveredQty;
      if (remaining <= 0) continue;
      const label = lineLabel(item.productName, remaining, item.options ?? {});
      if (item.category === "comida" && !item.ready) {
        fullyReady = false;
        if (item.started) started = true;
        preparingItems.push(label);
      } else {
        readyItems.push(label);
      }
    }

    const totalQty = items.reduce((sum, i) => sum + i.qty, 0);
    const totalDelivered = items.reduce((sum, i) => sum + i.deliveredQty, 0);
    const fullyDelivered = totalQty > 0 && totalDelivered === totalQty;
    result[order.code] = {
      active: !order.cancelled && !fullyDelivered,
      paid: order.paid,
      started,
      fullyReady,
      readyItems,
      preparingItems,
    };
  }

  const known = new Set(rows.map((order) => order.code));
  for (const code of clean) {
    if (!known.has(code)) {
      result[code] = {
        active: false,
        paid: false,
        started: false,
        fullyReady: false,
        readyItems: [],
        preparingItems: [],
      };
    }
  }
  return result;
}
