import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { UserError } from "@/lib/orders";
import { hashPin, verifyPin } from "@/lib/pin";
import type { Category, PaymentMethod, StaffRole } from "@/lib/types";

// Funciones del panel de administración: carta y stock, accesos del staff,
// diferencias de plata y resumen de caja. Server-only.

const name60 = (what: string) =>
  z.string().trim().min(1, `Poné ${what}`).max(60, `${what[0].toUpperCase()}${what.slice(1)} es muy largo (máximo 60 letras)`);

const optionList = z
  .array(z.string().trim().min(1).max(30, "Cada opción puede tener hasta 30 letras"))
  .max(20, "Máximo 20 opciones")
  .transform((list) => [...new Set(list)]);

// ---------------------------------------------------------------------
// Carta y stock
// ---------------------------------------------------------------------
export type AdminProduct = {
  id: number;
  name: string;
  description: string;
  price: number;
  category: Category;
  ingredients: string[];
  extras: string[];
  stock: number; // libre: lo reservado en carritos ya está descontado
  available: boolean;
  sort: number;
  sold: number; // unidades vendidas (pedidos no cancelados)
  held: number; // reservadas ahora en carritos de clientes (aún sin pedir)
};

export async function listProductsAdmin(): Promise<AdminProduct[]> {
  // Un solo viaje: productos + vendidos.
  const rows = await prisma.$queryRaw<(Omit<AdminProduct, "category"> & { category: string })[]>`
    select p.id, p.name, p.description, p.price, p.category::text as category,
           p.ingredients, p.extras, p.stock, p.available, p.sort,
           coalesce((
             select sum(i.qty)::int from pedidos.order_items i
             join pedidos.orders o on o.id = i.order_id
             where i.product_id = p.id and o.status <> 'cancelado'
           ), 0) as sold,
           coalesce((
             select sum(h.qty)::int from pedidos.cart_holds h
             where h.product_id = p.id and h.expires_at > now()
           ), 0) as held
    from pedidos.products p
    order by p.sort, p.id
  `;
  return rows.map((r) => ({ ...r, category: r.category as Category }));
}

export const productSchema = z.object({
  name: name60("el nombre"),
  description: z.string().trim().max(140, "La descripción es muy larga (máximo 140 letras)").default(""),
  price: z.number("Precio inválido").int("El precio va sin centavos").min(0, "El precio no puede ser negativo").max(1_000_000, "Precio demasiado alto"),
  category: z.enum(["comida", "bebida"], "Elegí si es comida o bebida"),
  ingredients: optionList.default([]),
  extras: optionList.default([]),
  stock: z.number("Stock inválido").int("El stock va en unidades enteras").min(0, "El stock no puede ser negativo").max(100_000, "Stock demasiado alto"),
  available: z.boolean().default(true),
  sort: z.number().int().min(0).max(10_000).default(0),
});
export type ProductInput = z.input<typeof productSchema>;

function parse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "Datos inválidos");
  return parsed.data;
}

function checkId(id: number): void {
  if (!Number.isInteger(id) || id <= 0) throw new UserError("Identificador inválido");
}

export async function saveProduct(raw: unknown, id?: number): Promise<{ id: number }> {
  const data = parse(productSchema, raw);
  if (id === undefined) {
    const created = await prisma.products.create({ data, select: { id: true } });
    return created;
  }
  checkId(id);
  const res = await prisma.products.updateMany({ where: { id }, data });
  if (res.count === 0) throw new UserError("No encontramos ese producto");
  return { id };
}

// Suma (o resta, para corregir) stock de forma atómica: si en el mismo
// momento entra un pedido, no se pisa. Nunca baja de 0.
export async function adjustStock(id: number, delta: number): Promise<{ stock: number }> {
  checkId(id);
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 10_000) {
    throw new UserError("Cantidad inválida (entre -10.000 y 10.000, sin cero)");
  }
  const rows = await prisma.$queryRaw<{ stock: number }[]>`
    update pedidos.products set stock = greatest(stock + ${delta}::int, 0)
    where id = ${id}::int
    returning stock
  `;
  if (!rows[0]) throw new UserError("No encontramos ese producto");
  return rows[0];
}

// ---------------------------------------------------------------------
// Accesos del staff (PIN por persona)
// ---------------------------------------------------------------------
export type StaffUserView = {
  id: number;
  name: string;
  role: StaffRole;
  active: boolean;
  createdAt: string;
};

export async function listStaffUsers(): Promise<StaffUserView[]> {
  const rows = await prisma.staff_users.findMany({
    select: { id: true, name: true, role: true, active: true, created_at: true },
    orderBy: [{ role: "asc" }, { name: "asc" }],
  });
  return rows.map((u) => ({
    id: u.id,
    name: u.name,
    role: u.role as StaffRole,
    active: u.active,
    createdAt: u.created_at.toISOString(),
  }));
}

const pinSchema = z
  .string()
  .trim()
  .regex(/^\d{4,8}$/, "El PIN tiene que tener de 4 a 8 números");

const roleSchema = z.enum(["admin", "finanzas", "cocina", "mostrador"], "Elegí el puesto");

// El login busca el PIN entre todos los usuarios activos: dos personas con el
// mismo PIN entrarían como la primera. Por eso se exige que sea único entre
// TODOS (también los desactivados): así reactivar a alguien nunca choca con
// el PIN de otro.
async function assertPinFree(
  db: Prisma.TransactionClient,
  pin: string,
  exceptId?: number,
): Promise<void> {
  const users = await db.staff_users.findMany({
    where: exceptId ? { id: { not: exceptId } } : {},
    select: { pin_hash: true },
  });
  for (const u of users) {
    if (await verifyPin(pin, u.pin_hash)) {
      throw new UserError("Ese PIN ya lo usa (o lo usó) otra persona. Elegí otro.");
    }
  }
}

// Las altas y los cambios de usuarios se hacen de a uno (candado de la base,
// dentro de una transacción): si dos admins eligen el mismo PIN en el mismo
// segundo, el segundo ve al primero y se rechaza. Cubre también el chequeo de
// "al menos un admin activo".
const STAFF_LOCK = 482_101;
const TX_OPTS = { timeout: 20_000, maxWait: 10_000 };

function withStaffLock<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`select pg_advisory_xact_lock(${STAFF_LOCK}::bigint)`;
    return fn(tx);
  }, TX_OPTS);
}

export async function createStaffUser(raw: unknown): Promise<{ id: number }> {
  const data = parse(
    z.object({ name: name60("el nombre"), role: roleSchema, pin: pinSchema }),
    raw,
  );
  const pinHash = await hashPin(data.pin); // fuera del candado: es lento a propósito
  return withStaffLock(async (tx) => {
    await assertPinFree(tx, data.pin);
    const exists = await tx.staff_users.findFirst({
      where: { name: data.name, role: data.role },
      select: { id: true },
    });
    if (exists) throw new UserError(`Ya hay alguien llamado ${data.name} en ese puesto`);
    return tx.staff_users.create({
      data: { name: data.name, role: data.role, pin_hash: pinHash },
      select: { id: true },
    });
  });
}

export async function updateStaffUser(
  id: number,
  raw: unknown,
  actorUserId: number,
): Promise<void> {
  checkId(id);
  const data = parse(
    z.object({ active: z.boolean().optional(), pin: pinSchema.optional() }),
    raw,
  );
  if (data.active === false && id === actorUserId) {
    throw new UserError("No podés desactivar tu propio usuario");
  }
  const pinHash = data.pin ? await hashPin(data.pin) : null;

  await withStaffLock(async (tx) => {
    const user = await tx.staff_users.findUnique({ where: { id }, select: { role: true, active: true } });
    if (!user) throw new UserError("No encontramos ese usuario");

    if (data.active === false && user.role === "admin" && user.active) {
      const admins = await tx.staff_users.count({ where: { role: "admin", active: true } });
      if (admins <= 1) throw new UserError("Tiene que quedar al menos un admin activo");
    }
    if (data.pin) await assertPinFree(tx, data.pin, id);

    await tx.staff_users.update({
      where: { id },
      data: {
        ...(data.active !== undefined ? { active: data.active } : {}),
        ...(pinHash ? { pin_hash: pinHash } : {}),
      },
    });
  });
}

// ---------------------------------------------------------------------
// Diferencias de plata (pagó de más / de menos)
// ---------------------------------------------------------------------
export type AdjustmentView = {
  id: number;
  orderId: number;
  orderNumber: number;
  customerName: string;
  kind: "devolver" | "cobrar";
  amount: number;
  payment: PaymentMethod;
  reason: string;
  createdBy: string;
  createdAt: string;
  settledBy: string | null;
  settledAt: string | null;
};

export const adjustmentSchema = z.object({
  orderId: z.number().int().positive(),
  kind: z.enum(["devolver", "cobrar"], "Elegí si hay que devolver o cobrar"),
  amount: z
    .number("Monto inválido")
    .int("El monto va sin centavos")
    .min(1, "El monto tiene que ser mayor a 0")
    .max(1_000_000, "Monto demasiado alto"),
  payment: z.enum(["efectivo", "transferencia"], "Elegí cómo se devuelve o cobra"),
  reason: z.string().trim().max(140, "El motivo es muy largo (máximo 140 letras)").default(""),
});
export type AdjustmentInput = z.input<typeof adjustmentSchema>;

export async function createAdjustment(raw: unknown, actor: string): Promise<{ id: number }> {
  const data = parse(adjustmentSchema, raw);
  // Un viaje: inserta solo si el pedido existe y no está cancelado.
  const rows = await prisma.$queryRaw<{ id: number }[]>`
    insert into pedidos.order_adjustments (order_id, kind, amount, payment, reason, created_by)
    select o.id, ${data.kind}::pedidos.tipo_diferencia, ${data.amount}::int,
           ${data.payment}::pedidos.medio_pago, ${data.reason}, ${actor}
    from pedidos.orders o
    where o.id = ${data.orderId}::bigint and o.status <> 'cancelado'
    returning id::int
  `;
  if (!rows[0]) throw new UserError("No encontramos ese pedido (o está cancelado)");
  return rows[0];
}

export async function settleAdjustment(id: number, actor: string): Promise<void> {
  checkId(id);
  const res = await prisma.order_adjustments.updateMany({
    where: { id, settled_at: null },
    data: { settled_at: new Date(), settled_by: actor },
  });
  if (res.count === 0) throw new UserError("Esa diferencia ya estaba resuelta o no existe");
}

// Deshacer "resuelta" (por si se tocó sin querer).
export async function reopenAdjustment(id: number): Promise<void> {
  checkId(id);
  const res = await prisma.order_adjustments.updateMany({
    where: { id, settled_at: { not: null } },
    data: { settled_at: null, settled_by: null },
  });
  if (res.count === 0) throw new UserError("Esa diferencia no estaba resuelta");
}

export async function listAdjustments(opts: { onlyPending?: boolean; limit?: number } = {}): Promise<AdjustmentView[]> {
  const rows = await prisma.order_adjustments.findMany({
    where: opts.onlyPending ? { settled_at: null } : {},
    orderBy: [{ settled_at: { sort: "asc", nulls: "first" } }, { created_at: "desc" }],
    take: Math.min(Math.max(opts.limit ?? 100, 1), 500),
    include: { orders: { select: { number: true, customer_name: true } } },
  });
  return rows.map((a) => ({
    id: Number(a.id),
    orderId: Number(a.order_id),
    orderNumber: a.orders.number,
    customerName: a.orders.customer_name,
    kind: a.kind,
    amount: a.amount,
    payment: a.payment,
    reason: a.reason,
    createdBy: a.created_by,
    createdAt: a.created_at.toISOString(),
    settledBy: a.settled_by,
    settledAt: a.settled_at ? a.settled_at.toISOString() : null,
  }));
}

// ---------------------------------------------------------------------
// Resumen de caja
// ---------------------------------------------------------------------
export type CashLine = {
  payment: PaymentMethod;
  orders: number; // pedidos cobrados
  sales: number; // total de esos pedidos
  refunded: number; // devoluciones hechas
  collectedExtra: number; // cobros extra hechos
  pendingRefund: number; // falta devolver
  pendingCollect: number; // falta cobrar
  net: number; // lo que debería haber: ventas - devuelto + cobrado extra
};

export async function cashSummary(): Promise<CashLine[]> {
  // Un viaje. Cuenta como cobrado todo pedido que pasó por finanzas (paid_at)
  // y no se canceló.
  const rows = await prisma.$queryRaw<Omit<CashLine, "net">[]>`
    with m(payment) as (values ('efectivo'::pedidos.medio_pago), ('transferencia'::pedidos.medio_pago)),
    v as (
      select o.payment, count(*)::int as orders, coalesce(sum(o.total), 0)::int as sales
      from pedidos.orders o
      where o.paid_at is not null and o.status <> 'cancelado'
      group by o.payment
    ),
    a as (
      select a.payment,
        coalesce(sum(a.amount) filter (where a.kind = 'devolver' and a.settled_at is not null), 0)::int as refunded,
        coalesce(sum(a.amount) filter (where a.kind = 'cobrar'   and a.settled_at is not null), 0)::int as collected_extra,
        coalesce(sum(a.amount) filter (where a.kind = 'devolver' and a.settled_at is null), 0)::int as pending_refund,
        coalesce(sum(a.amount) filter (where a.kind = 'cobrar'   and a.settled_at is null), 0)::int as pending_collect
      from pedidos.order_adjustments a
      group by a.payment
    )
    select m.payment::text as payment,
           coalesce(v.orders, 0) as orders, coalesce(v.sales, 0) as sales,
           coalesce(a.refunded, 0) as refunded, coalesce(a.collected_extra, 0) as "collectedExtra",
           coalesce(a.pending_refund, 0) as "pendingRefund", coalesce(a.pending_collect, 0) as "pendingCollect"
    from m left join v on v.payment = m.payment left join a on a.payment = m.payment
    order by m.payment
  `;
  return rows.map((r) => ({ ...r, net: r.sales - r.refunded + r.collectedExtra }));
}
