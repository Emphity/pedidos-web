import "server-only";
import { z } from "zod";
import { sql, withActor, type Sql } from "@/lib/db";
import { PG_INT4_ARRAY, PG_INT8_ARRAY, PG_TEXT_ARRAY, PG_UUID_ARRAY } from "@/lib/pg-types";
import type {
  CatalogItem,
  Category,
  ClientOrderView,
  OrderLine,
  OrderStatus,
  PaymentMethod,
  StaffOrder,
} from "@/lib/types";

// Todo el acceso a datos de pedidos. Server-only, async, SQL sobre `pedidos.*`.
// La base impone la máquina de estados con un trigger; acá cada transición
// además filtra por el estado esperado para dar errores claros.

// Error con mensaje apto para mostrar tal cual al usuario.
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserError";
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

// ---------------------------------------------------------------------
// Validación del pedido
// ---------------------------------------------------------------------
const optionList = z
  .array(z.string().trim().min(1).max(60))
  .max(20)
  .transform((list) => [...new Set(list)]);

export const placeOrderSchema = z
  .object({
    customerName: z
      .string()
      .trim()
      .min(1, "Poné tu nombre para que te llamemos")
      .max(60, "El nombre es muy largo (máximo 60 letras)"),
    tableLabel: z.string().trim().max(40, "La mesa es muy larga").optional(),
    payment: z.enum(["efectivo", "transferencia"], "Elegí cómo vas a pagar"),
    transferName: z.string().trim().max(80, "El nombre del titular es muy largo").optional(),
    lines: z
      .array(
        z.object({
          productId: z.number().int().positive(),
          qty: z
            .number("Cantidad inválida")
            .int("Cantidad inválida")
            .min(1, "La cantidad mínima es 1")
            .max(50, "La cantidad máxima por producto es 50"),
          removed: optionList.default([]),
          added: optionList.default([]),
          notes: z.string().trim().max(140, "La nota es muy larga (máximo 140 letras)").default(""),
        }),
      )
      .min(1, "Elegí al menos un producto")
      .max(30, "Demasiados productos en un pedido (máximo 30 líneas)"),
  })
  .superRefine((value, ctx) => {
    if (value.payment === "transferencia" && !value.transferName) {
      ctx.addIssue({
        code: "custom",
        path: ["transferName"],
        message: "Poné el nombre del titular de la cuenta que transfiere",
      });
    }
  });

export const transferNameSchema = z
  .string()
  .trim()
  .min(1, "Poné el nombre del titular de la cuenta que transfiere")
  .max(80, "El nombre del titular es muy largo");

// ---------------------------------------------------------------------
// Filas y mapeos
// ---------------------------------------------------------------------
type OrderRow = {
  id: number;
  number: number;
  token: string;
  table_label: string | null;
  customer_name: string;
  payment: PaymentMethod;
  transfer_name: string | null;
  total: number;
  status: OrderStatus;
  verified_by: string | null;
  rejection_reason: string | null;
  claimed_by: string | null;
  created_at: Date;
  updated_at: Date;
  paid_at: Date | null;
  claimed_at: Date | null;
  ready_at: Date | null;
  delivered_at: Date | null;
};

type ItemRow = {
  id: number;
  order_id: number;
  product_name: string;
  category: Category;
  unit_price: number;
  qty: number;
  removed: string[];
  added: string[];
  notes: string;
};

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

function toLine(r: ItemRow): OrderLine {
  return {
    id: r.id,
    productName: r.product_name,
    category: r.category,
    unitPrice: r.unit_price,
    qty: r.qty,
    removed: r.removed,
    added: r.added,
    notes: r.notes,
  };
}

async function loadLines(db: Sql, orderIds: number[]): Promise<Map<number, OrderLine[]>> {
  const map = new Map<number, OrderLine[]>();
  if (orderIds.length === 0) return map;
  const rows = await db<ItemRow[]>`
    select id, order_id, product_name, category::text as category, unit_price, qty,
           removed, added, notes
    from pedidos.order_items
    where order_id = any(${db.array(orderIds, PG_INT8_ARRAY)}::bigint[])
    order by id
  `;
  for (const r of rows) {
    const list = map.get(r.order_id) ?? [];
    list.push(toLine(r));
    map.set(r.order_id, list);
  }
  return map;
}

const orderColumns = () => sql`
  id, number, token, table_label, customer_name, payment::text as payment, transfer_name,
  total, status::text as status, verified_by, rejection_reason, claimed_by, created_at,
  updated_at, paid_at, claimed_at, ready_at, delivered_at
`;

// ---------------------------------------------------------------------
// Lecturas
// ---------------------------------------------------------------------
type ProductRow = {
  id: number;
  name: string;
  description: string;
  price: number;
  category: Category;
  ingredients: string[];
  extras: string[];
  stock: number;
  available: boolean;
};

export async function listCatalog(): Promise<CatalogItem[]> {
  const rows = await sql<ProductRow[]>`
    select id, name, description, price, category::text as category,
           ingredients, extras, stock, available
    from pedidos.products
    order by sort, id
  `;
  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    price: p.price,
    category: p.category,
    ingredients: p.ingredients,
    extras: p.extras,
    stock: p.stock,
    available: p.available,
  }));
}

export async function listStaffOrders(
  statuses: OrderStatus[],
  opts: { limit?: number; order?: "asc" | "desc" } = {},
): Promise<StaffOrder[]> {
  if (statuses.length === 0) return [];
  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? 200), 1), 1000);
  const direction = opts.order === "desc" ? sql`desc` : sql`asc`;
  const rows = await sql<OrderRow[]>`
    select ${orderColumns()}
    from pedidos.orders
    where status::text = any(${sql.array(statuses, PG_TEXT_ARRAY)}::text[])
    order by created_at ${direction}, id ${direction}
    limit ${limit}
  `;
  const lines = await loadLines(sql, rows.map((r) => r.id));
  return rows.map((r) => ({
    id: r.id,
    number: r.number,
    tableLabel: r.table_label,
    customerName: r.customer_name,
    payment: r.payment,
    transferName: r.transfer_name,
    total: r.total,
    status: r.status,
    verifiedBy: r.verified_by,
    rejectionReason: r.rejection_reason,
    claimedBy: r.claimed_by,
    createdAt: r.created_at.toISOString(),
    paidAt: iso(r.paid_at),
    claimedAt: iso(r.claimed_at),
    readyAt: iso(r.ready_at),
    deliveredAt: iso(r.delivered_at),
    lines: lines.get(r.id) ?? [],
  }));
}

export async function getOrdersByTokens(
  tokens: string[],
): Promise<Record<string, ClientOrderView | null>> {
  const valid = [...new Set(tokens.filter(isUuid).map((t) => t.toLowerCase()))];
  const result: Record<string, ClientOrderView | null> = {};
  for (const t of tokens) result[t] = null;
  if (valid.length === 0) return result;

  const rows = await sql<OrderRow[]>`
    select ${orderColumns()}
    from pedidos.orders
    where token = any(${sql.array(valid, PG_UUID_ARRAY)}::uuid[])
  `;
  const lines = await loadLines(sql, rows.map((r) => r.id));
  for (const r of rows) {
    const view: ClientOrderView = {
      token: r.token,
      number: r.number,
      status: r.status,
      customerName: r.customer_name,
      payment: r.payment,
      total: r.total,
      rejectionReason: r.rejection_reason,
      claimedBy: r.claimed_by,
      createdAt: r.created_at.toISOString(),
      updatedAt: r.updated_at.toISOString(),
      lines: lines.get(r.id) ?? [],
    };
    for (const t of tokens) {
      if (t.toLowerCase() === r.token) result[t] = view;
    }
  }
  return result;
}

// ---------------------------------------------------------------------
// Crear pedido
// ---------------------------------------------------------------------
export async function createOrder(
  raw: unknown,
): Promise<{ token: string; number: number }> {
  const parsed = placeOrderSchema.safeParse(raw);
  if (!parsed.success) {
    throw new UserError(parsed.error.issues[0]?.message ?? "Datos inválidos");
  }
  const input = parsed.data;
  const productIds = [...new Set(input.lines.map((l) => l.productId))].sort((a, b) => a - b);

  return withActor("cliente", async (tx) => {
    const prods = await tx<ProductRow[]>`
      select id, name, description, price, category::text as category,
             ingredients, extras, stock, available
      from pedidos.products
      where id = any(${tx.array(productIds, PG_INT4_ARRAY)}::int[])
    `;
    const byId = new Map(prods.map((p) => [p.id, p]));

    let total = 0;
    const qtyByProduct = new Map<number, number>();
    for (const line of input.lines) {
      const p = byId.get(line.productId);
      if (!p) throw new UserError("Uno de los productos ya no está en la carta");
      if (!p.available) throw new UserError(`${p.name} no está disponible por ahora`);
      const badRemoved = line.removed.find((r) => !p.ingredients.includes(r));
      if (badRemoved) throw new UserError(`${p.name} no lleva ${badRemoved}`);
      const badAdded = line.added.find((a) => !p.extras.includes(a));
      if (badAdded) throw new UserError(`${p.name} no tiene el extra ${badAdded}`);
      total += p.price * line.qty;
      qtyByProduct.set(p.id, (qtyByProduct.get(p.id) ?? 0) + line.qty);
    }

    // Descuento de stock atómico: si alguien se llevó el último, no pasa.
    for (const [id, qty] of [...qtyByProduct].sort((a, b) => a[0] - b[0])) {
      const updated = await tx`
        update pedidos.products
        set stock = stock - ${qty}
        where id = ${id} and available and stock >= ${qty}
        returning id
      `;
      if (updated.length === 0) {
        const p = byId.get(id)!;
        const [fresh] = await tx<{ stock: number }[]>`
          select stock from pedidos.products where id = ${id}
        `;
        const left = fresh?.stock ?? 0;
        throw new UserError(
          left > 0
            ? `De ${p.name} quedan solo ${left}. Bajá la cantidad y probá de nuevo`
            : `${p.name} se agotó. Sacalo del pedido y probá de nuevo`,
        );
      }
    }

    const transferName = input.payment === "transferencia" ? input.transferName! : null;
    const [order] = await tx<{ id: number; number: number; token: string }[]>`
      insert into pedidos.orders (customer_name, table_label, payment, transfer_name, total)
      values (
        ${input.customerName},
        ${input.tableLabel ? input.tableLabel : null},
        ${input.payment}::pedidos.medio_pago,
        ${transferName},
        ${total}
      )
      returning id, number, token
    `;

    for (const line of input.lines) {
      const p = byId.get(line.productId)!;
      await tx`
        insert into pedidos.order_items
          (order_id, product_id, product_name, category, unit_price, qty, removed, added, notes)
        values (
          ${order.id}, ${p.id}, ${p.name}, ${p.category}::pedidos.categoria, ${p.price},
          ${line.qty}, ${tx.array(line.removed, PG_TEXT_ARRAY)}::text[], ${tx.array(line.added, PG_TEXT_ARRAY)}::text[],
          ${line.notes}
        )
      `;
    }
    return { token: order.token, number: order.number };
  });
}

// ---------------------------------------------------------------------
// Transiciones
// ---------------------------------------------------------------------
type Current = { status: OrderStatus; claimed_by: string | null };
type Explain = (current: Current) => string;

// Si una transición no afectó filas, explica por qué con el estado actual.
async function conflict(tx: Sql, where: "id" | "token", key: number | string, explain: Explain) {
  const rows =
    where === "id"
      ? await tx<Current[]>`select status::text as status, claimed_by from pedidos.orders where id = ${key as number}`
      : await tx<Current[]>`select status::text as status, claimed_by from pedidos.orders where token = ${key as string}::uuid`;
  const current = rows[0];
  if (!current) return new UserError("No encontramos ese pedido");
  return new UserError(explain(current));
}

function checkId(id: number): void {
  if (!Number.isInteger(id) || id <= 0) throw new UserError("Pedido inválido");
}

function checkToken(token: string): void {
  if (!isUuid(token)) throw new UserError("No encontramos ese pedido");
}

function cleanName(name: string, label: string, max = 40): string {
  const clean = String(name ?? "").trim();
  if (!clean) throw new UserError(`Poné ${label}`);
  if (clean.length > max) throw new UserError(`${label[0].toUpperCase()}${label.slice(1)} es muy largo`);
  return clean;
}

const STATUS_PHRASE: Record<OrderStatus, string> = {
  pendiente_pago: "está pendiente de pago",
  rechazado: "fue rechazado",
  en_cola: "está en la cola de cocina",
  en_preparacion: "está en preparación",
  listo: "está listo",
  entregado: "ya fue entregado",
  cancelado: "fue cancelado",
};

const notPending: Explain = (c) => `El pedido ya no está pendiente de pago (${STATUS_PHRASE[c.status]})`;

export async function acceptPayment(id: number, actor: string): Promise<void> {
  checkId(id);
  await withActor(actor, async (tx) => {
    const rows = await tx`
      update pedidos.orders
      set status = 'en_cola', verified_by = ${actor}
      where id = ${id} and status = 'pendiente_pago'
      returning id
    `;
    if (rows.length === 0) throw await conflict(tx, "id", id, notPending);
  });
}

export async function rejectPayment(id: number, reason: string, actor: string): Promise<void> {
  checkId(id);
  const clean = String(reason ?? "").trim();
  if (!clean) throw new UserError("Escribí el motivo del rechazo");
  if (clean.length > 200) throw new UserError("El motivo es muy largo (máximo 200 letras)");
  await withActor(actor, async (tx) => {
    const rows = await tx`
      update pedidos.orders
      set status = 'rechazado', rejection_reason = ${clean}, verified_by = ${actor}
      where id = ${id} and status = 'pendiente_pago'
      returning id
    `;
    if (rows.length === 0) throw await conflict(tx, "id", id, notPending);
    // Un pedido rechazado no retiene stock: se devuelve acá (y se vuelve a
    // reservar si el cliente reenvía la transferencia).
    await restock(tx, id);
  });
}

export async function resubmitTransfer(token: string, transferName: string): Promise<void> {
  checkToken(token);
  const parsed = transferNameSchema.safeParse(transferName);
  if (!parsed.success) throw new UserError(parsed.error.issues[0].message);
  await withActor("cliente", async (tx) => {
    const rows = await tx`
      update pedidos.orders
      set status = 'pendiente_pago', transfer_name = ${parsed.data}, verified_by = null
      where token = ${token}::uuid and status = 'rechazado' and payment = 'transferencia'
      returning id
    `;
    if (rows.length === 0) {
      throw await conflict(tx, "token", token, (c) =>
        c.status === "pendiente_pago"
          ? "Ese pedido ya está esperando que finanzas verifique el pago"
          : `Este pedido no se puede reenviar porque ${STATUS_PHRASE[c.status]}`,
      );
    }
    await reserveStock(tx, rows[0].id);
  });
}

// Vuelve a descontar el stock de todas las líneas (rechazado -> pendiente_pago).
// Si algo no alcanza lanza UserError y la transacción entera se revierte.
async function reserveStock(tx: Sql, orderId: number): Promise<void> {
  const needs = await tx<{ product_id: number; name: string; q: number }[]>`
    select product_id, min(product_name) as name, sum(qty)::int as q
    from pedidos.order_items
    where order_id = ${orderId} and product_id is not null
    group by product_id
    order by product_id
  `;
  const missing: string[] = [];
  for (const n of needs) {
    const updated = await tx`
      update pedidos.products
      set stock = stock - ${n.q}
      where id = ${n.product_id} and available and stock >= ${n.q}
      returning id
    `;
    if (updated.length === 0) missing.push(n.name);
  }
  if (missing.length > 0) {
    throw new UserError(
      `Mientras tanto se agotó o ya no está disponible: ${missing.join(", ")}. Cancelá este pedido y armá uno nuevo.`,
    );
  }
}

async function restock(tx: Sql, orderId: number): Promise<void> {
  await tx`
    update pedidos.products p
    set stock = p.stock + s.q
    from (
      select product_id, sum(qty)::int as q
      from pedidos.order_items
      where order_id = ${orderId}
      group by product_id
    ) s
    where p.id = s.product_id
  `;
}

// El cliente solo puede cancelar mientras el pago no está aceptado.
export async function cancelOrderByToken(token: string): Promise<void> {
  checkToken(token);
  await withActor("cliente", async (tx) => {
    // Bloquea la fila y lee el estado previo de forma atómica.
    const rows = await tx<{ id: number; status: OrderStatus }[]>`
      select id, status::text as status
      from pedidos.orders
      where token = ${token}::uuid and status in ('pendiente_pago', 'rechazado')
      for update
    `;
    if (rows.length > 0) {
      await tx`update pedidos.orders set status = 'cancelado' where id = ${rows[0].id}`;
    }
    if (rows.length === 0) {
      throw await conflict(tx, "token", token, (c) =>
        c.status === "cancelado"
          ? "Ese pedido ya estaba cancelado"
          : "Este pedido ya se pagó y está en marcha: pedí la cancelación en el mostrador",
      );
    }
    // Un rechazado ya devolvió el stock al rechazarse.
    if (rows[0].status !== "rechazado") await restock(tx, rows[0].id);
  });
}

// Finanzas / admin: cancela mientras no esté listo, devuelve el stock.
export async function cancelOrder(id: number, actor: string): Promise<void> {
  checkId(id);
  await withActor(actor, async (tx) => {
    const rows = await tx<{ id: number; status: OrderStatus }[]>`
      select id, status::text as status
      from pedidos.orders
      where id = ${id}
        and status in ('pendiente_pago', 'rechazado', 'en_cola', 'en_preparacion')
      for update
    `;
    if (rows.length > 0) {
      await tx`update pedidos.orders set status = 'cancelado' where id = ${id}`;
    }
    if (rows.length === 0) {
      throw await conflict(tx, "id", id, (c) =>
        c.status === "cancelado"
          ? "Ese pedido ya estaba cancelado"
          : `Ese pedido ya no se puede cancelar porque ${STATUS_PHRASE[c.status]}`,
      );
    }
    // Un rechazado ya devolvió el stock al rechazarse.
    if (rows[0].status !== "rechazado") await restock(tx, id);
  });
}

export async function claimOrder(id: number, cookName: string, actor: string): Promise<void> {
  checkId(id);
  const cook = cleanName(cookName, "tu nombre");
  await withActor(actor, async (tx) => {
    const rows = await tx`
      update pedidos.orders
      set status = 'en_preparacion', claimed_by = ${cook}
      where id = ${id} and status = 'en_cola'
      returning id
    `;
    if (rows.length === 0) {
      throw await conflict(tx, "id", id, (c) =>
        c.status === "en_preparacion"
          ? `Ese pedido ya lo tomó ${c.claimed_by ?? "otra persona"}`
          : `Ese pedido ya no está en la cola (${STATUS_PHRASE[c.status]})`,
      );
    }
  });
}

export async function releaseOrder(id: number, actor: string): Promise<void> {
  checkId(id);
  await withActor(actor, async (tx) => {
    const rows = await tx`
      update pedidos.orders
      set status = 'en_cola'
      where id = ${id} and status = 'en_preparacion'
      returning id
    `;
    if (rows.length === 0) {
      throw await conflict(tx, "id", id, (c) => `Ese pedido ya no está en preparación (${STATUS_PHRASE[c.status]})`);
    }
  });
}

export async function markReady(id: number, actor: string): Promise<void> {
  checkId(id);
  await withActor(actor, async (tx) => {
    const rows = await tx`
      update pedidos.orders
      set status = 'listo'
      where id = ${id} and status = 'en_preparacion'
      returning id
    `;
    if (rows.length === 0) {
      throw await conflict(tx, "id", id, (c) =>
        c.status === "listo"
          ? "Ese pedido ya estaba marcado como listo"
          : `Ese pedido ya no está en preparación (${STATUS_PHRASE[c.status]})`,
      );
    }
  });
}

export async function deliverOrder(id: number, actor: string): Promise<void> {
  checkId(id);
  await withActor(actor, async (tx) => {
    const rows = await tx`
      update pedidos.orders
      set status = 'entregado'
      where id = ${id} and status = 'listo'
      returning id
    `;
    if (rows.length === 0) {
      throw await conflict(tx, "id", id, (c) =>
        c.status === "entregado"
          ? "Ese pedido ya se había entregado"
          : `Ese pedido todavía no está listo (${STATUS_PHRASE[c.status]})`,
      );
    }
  });
}

export async function undoDeliverOrder(id: number, actor: string): Promise<void> {
  checkId(id);
  await withActor(actor, async (tx) => {
    const rows = await tx`
      update pedidos.orders
      set status = 'listo'
      where id = ${id} and status = 'entregado'
      returning id
    `;
    if (rows.length === 0) {
      throw await conflict(tx, "id", id, (c) => `Ese pedido no figura como entregado (${STATUS_PHRASE[c.status]})`);
    }
  });
}

export async function setProductAvailability(
  productId: number,
  available: boolean,
): Promise<void> {
  if (!Number.isInteger(productId) || productId <= 0) throw new UserError("Producto inválido");
  const rows = await sql`
    update pedidos.products set available = ${available} where id = ${productId} returning id
  `;
  if (rows.length === 0) throw new UserError("No encontramos ese producto");
}
