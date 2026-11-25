import "server-only";
import { z } from "zod";
import { sql } from "@/lib/db";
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
// Consultas en UN solo viaje
// ---------------------------------------------------------------------
// Con `prepare: false` postgres.js hace un viaje extra (Parse+Describe) antes
// de ejecutar cualquier consulta con parámetros. Con la base lejos eso duplica
// la latencia, así que las consultas parametrizadas van por el protocolo simple
// (`sql.unsafe` sin argumentos) y los valores se incrustan como literales que
// NO pueden inyectar nada: los textos viajan en base64 (alfabeto sin comillas ni
// barras) decodificados en el servidor, y los números se validan como enteros.
class Raw {
  constructor(readonly text: string) {}
}

function lit(v: unknown): string {
  if (v instanceof Raw) return v.text;
  if (v === null || v === undefined) return "null";
  if (typeof v === "number") {
    if (!Number.isSafeInteger(v)) throw new UserError("Número inválido");
    return String(v);
  }
  if (typeof v === "boolean") return v ? "true" : "false";
  if (Array.isArray(v)) return `array[${v.map(lit).join(",")}]`;
  if (typeof v === "string") {
    const b64 = Buffer.from(v, "utf8").toString("base64");
    return `convert_from(decode('${b64}','base64'),'UTF8')`;
  }
  throw new Error("Tipo de valor no soportado en la consulta");
}

function build(strings: TemplateStringsArray, vals: unknown[]): string {
  let out = strings[0];
  for (let i = 0; i < vals.length; i++) out += lit(vals[i]) + strings[i + 1];
  return out;
}

// Fragmento de SQL fijo (los valores interpolados se incrustan como literales).
const r = (strings: TemplateStringsArray, ...vals: unknown[]): Raw => new Raw(build(strings, vals));

// Ejecuta una consulta en un único viaje.
async function q<T extends object>(strings: TemplateStringsArray, ...vals: unknown[]): Promise<T[]> {
  return (await sql.unsafe<T[]>(build(strings, vals))) as unknown as T[];
}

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

type OrderRowWithLines = OrderRow & { lines: OrderLine[] };

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

const orderColumns = r`
  o.id, o.number, o.token, o.table_label, o.customer_name, o.payment::text as payment,
  o.transfer_name, o.total, o.status::text as status, o.verified_by, o.rejection_reason,
  o.claimed_by, o.created_at, o.updated_at, o.paid_at, o.claimed_at, o.ready_at, o.delivered_at,
  coalesce((
    select json_agg(json_build_object(
      'id', i.id, 'productName', i.product_name, 'category', i.category::text,
      'unitPrice', i.unit_price, 'qty', i.qty, 'removed', i.removed, 'added', i.added,
      'notes', i.notes
    ) order by i.id)
    from pedidos.order_items i
    where i.order_id = o.id
  ), '[]'::json) as lines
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
  const direction = opts.order === "desc" ? r`desc` : r`asc`;
  const rows = await q<OrderRowWithLines>`
    select ${orderColumns}
    from pedidos.orders o
    where o.status::text = any(${statuses}::text[])
    order by o.created_at ${direction}, o.id ${direction}
    limit ${limit}
  `;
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
    lines: r.lines,
  }));
}

export async function getOrdersByTokens(
  tokens: string[],
): Promise<Record<string, ClientOrderView | null>> {
  const valid = [...new Set(tokens.filter(isUuid).map((t) => t.toLowerCase()))];
  const result: Record<string, ClientOrderView | null> = {};
  for (const t of tokens) result[t] = null;
  if (valid.length === 0) return result;

  const rows = await q<OrderRowWithLines>`
    select ${orderColumns}
    from pedidos.orders o
    where o.token = any(${valid}::uuid[])
  `;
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
      lines: r.lines,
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
// La función SQL pedidos.crear_pedido (migración 002) valida, descuenta stock
// e inserta todo en un único viaje. Sus errores de negocio traen SQLSTATE PD001.
const BUSINESS_ERROR = "PD001";

export async function createOrder(
  raw: unknown,
): Promise<{ token: string; number: number }> {
  const parsed = placeOrderSchema.safeParse(raw);
  if (!parsed.success) {
    throw new UserError(parsed.error.issues[0]?.message ?? "Datos inválidos");
  }
  const input = parsed.data;
  const payload = {
    customerName: input.customerName,
    tableLabel: input.tableLabel ? input.tableLabel : null,
    payment: input.payment,
    transferName: input.payment === "transferencia" ? input.transferName! : null,
    lines: input.lines.map((l) => ({
      productId: l.productId,
      qty: l.qty,
      removed: l.removed,
      added: l.added,
      notes: l.notes,
    })),
  };
  try {
    const [order] = await q<{ token: string; number: number }>`
      select token, number from pedidos.crear_pedido(${JSON.stringify(payload)}::text::jsonb)
    `;
    return { token: order.token, number: order.number };
  } catch (err) {
    if ((err as { code?: string }).code === BUSINESS_ERROR) {
      throw new UserError((err as Error).message);
    }
    throw err;
  }
}

// ---------------------------------------------------------------------
// Transiciones
// ---------------------------------------------------------------------
// Cada transición es UN solo statement (un viaje a la base): un CTE `cur`
// lee el estado visible, el UPDATE fija `pedidos.actor` para la auditoría con
// set_config en su FROM (el trigger AFTER lo lee al final del statement) y,
// si hace falta, otro CTE devuelve/reserva stock. Solo si el UPDATE no afectó
// filas se arma el mensaje de error, con el estado que ya vino en la misma
// respuesta (o con una consulta extra si hubo una carrera).
type Current = { status: OrderStatus; claimed_by: string | null };
type Explain = (current: Current) => string;
type TransitionRow = Current & { done: number | null; missing?: string | null };
type Fragment = Raw;

async function conflict(where: "id" | "token", key: number | string, explain: Explain) {
  const rows =
    where === "id"
      ? await q<Current>`select status::text as status, claimed_by from pedidos.orders where id = ${key as number}`
      : await q<Current>`select status::text as status, claimed_by from pedidos.orders where token = ${key as string}::uuid`;
  const current = rows[0];
  if (!current) return new UserError("No encontramos ese pedido");
  return new UserError(explain(current));
}

// Interpreta la respuesta de una transición; lanza UserError si no se aplicó.
async function settle(
  rows: TransitionRow[],
  fromStates: OrderStatus[],
  where: "id" | "token",
  key: number | string,
  explain: Explain,
): Promise<void> {
  const r = rows[0];
  if (r && r.done != null) return;
  if (!r) throw new UserError("No encontramos ese pedido");
  // Si el estado leído todavía permitía la transición, otro cambió la fila en
  // medio: releemos para explicar con el estado real.
  if (fromStates.includes(r.status)) throw await conflict(where, key, explain);
  throw new UserError(explain(r));
}

const condFor = (where: "id" | "token", key: number | string): Fragment =>
  where === "id" ? r`o.id = ${key as number}` : r`o.token = ${key as string}::uuid`;

// Transición simple (sin stock). `set` son las columnas a cambiar.
async function simpleTransition(
  where: "id" | "token",
  key: number | string,
  actor: string,
  from: OrderStatus,
  set: Fragment,
  explain: Explain,
): Promise<void> {
  const cond = condFor(where, key);
  const rows = await q<TransitionRow>`
    with cur as (
      select o.id, o.status::text as status, o.claimed_by from pedidos.orders o where ${cond}
    ), u as (
      update pedidos.orders o set ${set}
      from (select set_config('pedidos.actor', ${actor}::text, true)) a
      where ${cond} and o.status = ${from}::pedidos.estado_pedido
      returning o.id
    )
    select (select id from u) as done, cur.status, cur.claimed_by from cur
  `;
  await settle(rows, [from], where, key, explain);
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
  await simpleTransition(
    "id", id, actor, "pendiente_pago",
    r`status = 'en_cola', verified_by = ${actor}`,
    notPending,
  );
}

export async function rejectPayment(id: number, reason: string, actor: string): Promise<void> {
  checkId(id);
  const clean = String(reason ?? "").trim();
  if (!clean) throw new UserError("Escribí el motivo del rechazo");
  if (clean.length > 200) throw new UserError("El motivo es muy largo (máximo 200 letras)");
  // Un pedido rechazado no retiene stock: se devuelve en el mismo statement
  // (y se vuelve a reservar si el cliente reenvía la transferencia).
  const rows = await q<TransitionRow>`
    with cur as (
      select o.id, o.status::text as status, o.claimed_by from pedidos.orders o where o.id = ${id}
    ), u as (
      update pedidos.orders o
      set status = 'rechazado', rejection_reason = ${clean}, verified_by = ${actor}
      from (select set_config('pedidos.actor', ${actor}::text, true)) a
      where o.id = ${id} and o.status = 'pendiente_pago'
      returning o.id
    ), r as (
      update pedidos.products p
      set stock = p.stock + s.q
      from (
        select product_id, sum(qty)::int as q
        from pedidos.order_items
        where order_id = (select id from u)
        group by product_id
      ) s
      where p.id = s.product_id
      returning p.id
    )
    select (select id from u) as done, cur.status, cur.claimed_by from cur
  `;
  await settle(rows, ["pendiente_pago"], "id", id, notPending);
}

export async function resubmitTransfer(token: string, transferName: string): Promise<void> {
  checkToken(token);
  const parsed = transferNameSchema.safeParse(transferName);
  if (!parsed.success) throw new UserError(parsed.error.issues[0].message);
  const explain: Explain = (c) =>
    c.status === "pendiente_pago"
      ? "Ese pedido ya está esperando que finanzas verifique el pago"
      : `Este pedido no se puede reenviar porque ${STATUS_PHRASE[c.status]}`;
  // Vuelve a reservar el stock de todas las líneas (rechazado -> pendiente_pago).
  // `target` bloquea el pedido; `locked` bloquea los productos (en orden de id)
  // y `chk` decide si alcanza todo: si no, no se cambia nada y se informa qué falta.
  const rows = await q<TransitionRow>`
    with cur as (
      select o.id, o.status::text as status, o.claimed_by from pedidos.orders o
      where o.token = ${token}::uuid
    ), target as (
      select o.id from pedidos.orders o
      where o.token = ${token}::uuid and o.status = 'rechazado' and o.payment = 'transferencia'
      for update
    ), needs as (
      select i.product_id, min(i.product_name) as name, sum(i.qty)::int as q
      from pedidos.order_items i
      where i.order_id in (select id from target) and i.product_id is not null
      group by i.product_id
    ), locked as (
      select p.id, p.stock, p.available from pedidos.products p
      where p.id in (select product_id from needs)
      order by p.id
      for update
    ), chk as (
      select n.product_id, n.name, n.q, (l.available and l.stock >= n.q) as ok
      from needs n join locked l on l.id = n.product_id
    ), u as (
      update pedidos.orders o
      set status = 'pendiente_pago', transfer_name = ${parsed.data}, verified_by = null
      from target t, (select set_config('pedidos.actor', 'cliente', true)) a
      where o.id = t.id and not exists (select 1 from chk where not ok)
      returning o.id
    ), r as (
      update pedidos.products p
      set stock = p.stock - c.q
      from chk c
      where p.id = c.product_id and exists (select 1 from u)
      returning p.id
    )
    select (select id from u) as done, cur.status, cur.claimed_by,
           (select string_agg(name, ', ' order by product_id) from chk where not ok) as missing
    from cur
  `;
  if (rows[0]?.done == null && rows[0]?.missing) {
    throw new UserError(
      `Mientras tanto se agotó o ya no está disponible: ${rows[0].missing}. Cancelá este pedido y armá uno nuevo.`,
    );
  }
  await settle(rows, ["rechazado"], "token", token, explain);
}

// Cancelación: bloquea la fila, lee el estado previo y devuelve el stock salvo
// que viniera de 'rechazado' (ya lo devolvió al rechazarse), todo en un statement.
async function cancelTransition(
  where: "id" | "token",
  key: number | string,
  actor: string,
  fromStates: OrderStatus[],
  explain: Explain,
): Promise<void> {
  const cond = condFor(where, key);
  const rows = await q<TransitionRow>`
    with cur as (
      select o.id, o.status::text as status, o.claimed_by from pedidos.orders o where ${cond}
    ), target as (
      select o.id, o.status::text as prev from pedidos.orders o
      where ${cond}
        and o.status::text = any(${fromStates}::text[])
      for update
    ), u as (
      update pedidos.orders o
      set status = 'cancelado'
      from target t, (select set_config('pedidos.actor', ${actor}::text, true)) a
      where o.id = t.id
      returning o.id
    ), r as (
      update pedidos.products p
      set stock = p.stock + s.q
      from (
        select i.product_id, sum(i.qty)::int as q
        from pedidos.order_items i
        where i.order_id in (select id from target where prev <> 'rechazado')
        group by i.product_id
      ) s
      where p.id = s.product_id
      returning p.id
    )
    select (select id from u) as done, cur.status, cur.claimed_by from cur
  `;
  await settle(rows, fromStates, where, key, explain);
}

// El cliente solo puede cancelar mientras el pago no está aceptado.
export async function cancelOrderByToken(token: string): Promise<void> {
  checkToken(token);
  await cancelTransition("token", token, "cliente", ["pendiente_pago", "rechazado"], (c) =>
    c.status === "cancelado"
      ? "Ese pedido ya estaba cancelado"
      : "Este pedido ya se pagó y está en marcha: pedí la cancelación en el mostrador",
  );
}

// Finanzas / admin: cancela mientras no esté listo, devuelve el stock.
export async function cancelOrder(id: number, actor: string): Promise<void> {
  checkId(id);
  await cancelTransition(
    "id", id, actor,
    ["pendiente_pago", "rechazado", "en_cola", "en_preparacion"],
    (c) =>
      c.status === "cancelado"
        ? "Ese pedido ya estaba cancelado"
        : `Ese pedido ya no se puede cancelar porque ${STATUS_PHRASE[c.status]}`,
  );
}

export async function claimOrder(id: number, cookName: string, actor: string): Promise<void> {
  checkId(id);
  const cook = cleanName(cookName, "tu nombre");
  await simpleTransition(
    "id", id, actor, "en_cola",
    r`status = 'en_preparacion', claimed_by = ${cook}`,
    (c) =>
      c.status === "en_preparacion"
        ? `Ese pedido ya lo tomó ${c.claimed_by ?? "otra persona"}`
        : `Ese pedido ya no está en la cola (${STATUS_PHRASE[c.status]})`,
  );
}

export async function releaseOrder(id: number, actor: string): Promise<void> {
  checkId(id);
  await simpleTransition(
    "id", id, actor, "en_preparacion",
    r`status = 'en_cola'`,
    (c) => `Ese pedido ya no está en preparación (${STATUS_PHRASE[c.status]})`,
  );
}

export async function markReady(id: number, actor: string): Promise<void> {
  checkId(id);
  await simpleTransition(
    "id", id, actor, "en_preparacion",
    r`status = 'listo'`,
    (c) =>
      c.status === "listo"
        ? "Ese pedido ya estaba marcado como listo"
        : `Ese pedido ya no está en preparación (${STATUS_PHRASE[c.status]})`,
  );
}

export async function deliverOrder(id: number, actor: string): Promise<void> {
  checkId(id);
  await simpleTransition(
    "id", id, actor, "listo",
    r`status = 'entregado'`,
    (c) =>
      c.status === "entregado"
        ? "Ese pedido ya se había entregado"
        : `Ese pedido todavía no está listo (${STATUS_PHRASE[c.status]})`,
  );
}

export async function undoDeliverOrder(id: number, actor: string): Promise<void> {
  checkId(id);
  await simpleTransition(
    "id", id, actor, "entregado",
    r`status = 'listo'`,
    (c) => `Ese pedido no figura como entregado (${STATUS_PHRASE[c.status]})`,
  );
}

export async function setProductAvailability(
  productId: number,
  available: boolean,
): Promise<void> {
  if (!Number.isInteger(productId) || productId <= 0) throw new UserError("Producto inválido");
  const rows = await q`
    update pedidos.products set available = ${available} where id = ${productId} returning id
  `;
  if (rows.length === 0) throw new UserError("No encontramos ese producto");
}
