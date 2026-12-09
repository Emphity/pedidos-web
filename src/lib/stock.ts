import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { subscribe } from "@/lib/events";
import { isUuid, UserError } from "@/lib/orders";
import type { HeldStockItem, StockItem } from "@/lib/types";

// Reservas de stock desde el carrito (migración 006).
//
// Apenas alguien agrega algo al carrito, el celular llama a syncCartHolds con
// lo que tiene: la base reserva esas unidades (las descuenta del stock libre)
// y devuelve cuánto le tocó. Así nadie arma un carrito con algo que no hay, y
// si dos quieren el último, se lo lleva el primero. Las reservas vencen solas
// si el celular deja de renovarlas (HOLD_TTL_SECONDS).

export const HOLD_TTL_SECONDS = 10 * 60;
const MAX_PRODUCTS = 60;
const MAX_QTY = 200;

type Row = { r_product: number; r_held: number; r_stock: number; r_available: boolean };

export async function syncCartHolds(
  session: string,
  wanted: Record<string, number>,
): Promise<HeldStockItem[]> {
  if (!isUuid(session)) throw new UserError("Sesión inválida, recargá la página");
  const clean: Record<string, number> = {};
  const entries = Object.entries(wanted ?? {});
  if (entries.length > MAX_PRODUCTS) throw new UserError("Demasiados productos en el carrito");
  for (const [k, v] of entries) {
    const id = Number(k);
    const qty = Number(v);
    if (!Number.isInteger(id) || id <= 0) continue;
    if (!Number.isInteger(qty) || qty <= 0) continue;
    clean[String(id)] = Math.min(qty, MAX_QTY);
  }
  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    select r_product, r_held, r_stock, r_available
    from pedidos.sincronizar_reservas(
      ${session}::uuid, ${JSON.stringify(clean)}::jsonb, ${HOLD_TTL_SECONDS}::int
    )
  `);
  invalidateStock();
  return rows.map((r) => ({
    id: r.r_product,
    held: r.r_held,
    stock: r.r_stock,
    available: r.r_available,
  }));
}

// ---------------------------------------------------------------------
// Foto compartida del stock
// ---------------------------------------------------------------------
// Cada cambio de stock se manda a todos los celulares por el canal en vivo.
// Una sola lectura de la base sirve para todos; se descarta con cada aviso.
type StockCache = { gen: number; at: number; value: StockItem[] | null; pending: Promise<StockItem[]> | null };

const g = globalThis as unknown as {
  __stockCache?: StockCache;
  __stockHooked?: boolean;
  __stockSweeper?: ReturnType<typeof setInterval>;
};
const cache = (g.__stockCache ??= { gen: 0, at: 0, value: null, pending: null });
const TTL_MS = 5000;

function invalidateStock(): void {
  cache.gen++;
  cache.value = null;
  cache.pending = null;
}

if (!g.__stockHooked) {
  g.__stockHooked = true;
  subscribe(invalidateStock, "stock");
}

async function loadStock(): Promise<StockItem[]> {
  const rows = await prisma.$queryRaw<StockItem[]>`
    select id, stock, available from pedidos.products order by id
  `;
  return rows.map((r) => ({ id: r.id, stock: r.stock, available: r.available }));
}

export function getStockCached(): Promise<StockItem[]> {
  if (cache.value && Date.now() - cache.at < TTL_MS) return Promise.resolve(cache.value);
  if (!cache.pending) {
    const gen = cache.gen;
    const p = loadStock()
      .then((value) => {
        if (cache.gen === gen) {
          cache.value = value;
          cache.at = Date.now();
        }
        return value;
      })
      .finally(() => {
        if (cache.pending === p) cache.pending = null;
      });
    cache.pending = p;
  }
  return cache.pending;
}

// ---------------------------------------------------------------------
// Barrendero: devuelve al stock las reservas vencidas (carritos abandonados).
// También lo hacen sincronizar_reservas y crear_pedido, pero si nadie toca
// nada el stock igual tiene que volver.
// ---------------------------------------------------------------------
const SWEEP_MS = 30_000;

export function startHoldSweeper(): void {
  if (g.__stockSweeper || process.env.NEXT_PHASE === "phase-production-build") return;
  g.__stockSweeper = setInterval(() => {
    prisma
      .$queryRaw<{ n: number }[]>`select pedidos.liberar_reservas_vencidas() as n`
      .then((rows) => {
        if ((rows[0]?.n ?? 0) > 0) invalidateStock();
      })
      .catch((error: unknown) => {
        console.error("[stock] no se pudieron liberar reservas vencidas:", (error as Error).message);
      });
  }, SWEEP_MS);
  g.__stockSweeper.unref?.();
}
