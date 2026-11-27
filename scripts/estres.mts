// Prueba de estrés contra la base real (Supabase) y el servidor que esté corriendo.
//
//   pnpm stress                 → niveles 50, 100 y 200 clientes
//   pnpm stress 300             → un solo nivel
//   STRESS_URL=http://... pnpm stress   (default http://localhost:3000)
//
// Simula la noche completa por nivel: N clientes piden a la vez, siguen su
// pedido, N celulares escuchan el canal en vivo y el staff (finanzas, 3 de
// cocina, mostrador) lleva todos los pedidos hasta "entregado".
//
// Limpieza: todos los pedidos de prueba se crean con el nombre "zz-estres" y
// se borran al final; el stock y el contador de números de pedido vuelven a
// como estaban. Si el script se corta a la mitad, correrlo de nuevo limpia.
import { stopListening } from "../src/lib/events";
import { disconnectDb, prisma } from "../src/lib/db";
import {
  acceptPayment,
  claimOrder,
  createOrder,
  deliverOrder,
  getOrdersByTokens,
  listCatalog,
  listStaffOrders,
  markReady,
} from "../src/lib/orders";

const BASE = process.env.STRESS_URL ?? "http://localhost:3000";
const NAME = "zz-estres";
const levels = process.argv.slice(2).map(Number).filter((n) => n > 0);
const LEVELS = levels.length ? levels : [50, 100, 200];

// ---------- medición ----------
type Stat = { ms: number[]; errors: Map<string, number> };
const stats = new Map<string, Stat>();
function stat(name: string): Stat {
  let s = stats.get(name);
  if (!s) stats.set(name, (s = { ms: [], errors: new Map() }));
  return s;
}
async function timed<T>(name: string, fn: () => Promise<T>): Promise<T | undefined> {
  const t0 = performance.now();
  try {
    const v = await fn();
    stat(name).ms.push(performance.now() - t0);
    return v;
  } catch (e) {
    const msg = ((e as Error).message ?? String(e)).slice(0, 90);
    const s = stat(name);
    s.errors.set(msg, (s.errors.get(msg) ?? 0) + 1);
    return undefined;
  }
}
const pct = (a: number[], p: number) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
function report(level: number, wallMs: number, extra: string[]) {
  console.log(`\n=== ${level} clientes — ${(wallMs / 1000).toFixed(1)} s en total ===`);
  console.log("operación".padEnd(26) + "ok".padStart(6) + "err".padStart(6) + "p50".padStart(8) + "p95".padStart(8) + "máx".padStart(8));
  for (const [name, s] of stats) {
    const errs = [...s.errors.values()].reduce((a, b) => a + b, 0);
    console.log(
      name.padEnd(26) +
        String(s.ms.length).padStart(6) +
        String(errs).padStart(6) +
        `${pct(s.ms, 50).toFixed(0)}`.padStart(8) +
        `${pct(s.ms, 95).toFixed(0)}`.padStart(8) +
        `${Math.max(0, ...s.ms).toFixed(0)}`.padStart(8),
    );
    for (const [m, c] of s.errors) console.log(`    ✗ ${c}× ${m}`);
  }
  for (const line of extra) console.log(line);
  stats.clear();
}
const pool = async <T,>(items: T[], size: number, fn: (x: T) => Promise<unknown>) => {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]);
    }),
  );
};

// ---------- canal en vivo (SSE) ----------
type Listener = { received: number[]; close: () => void; ready: Promise<boolean> };
function openSse(): Listener {
  const ctrl = new AbortController();
  const received: number[] = [];
  let resolveReady: (ok: boolean) => void = () => {};
  const ready = new Promise<boolean>((r) => (resolveReady = r));
  (async () => {
    try {
      const res = await fetch(`${BASE}/api/events`, { signal: ctrl.signal });
      if (!res.ok || !res.body) return resolveReady(false);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf("\n\n")) >= 0) {
          const msg = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          if (msg.includes("data: connected")) resolveReady(true);
          else if (msg.includes("data: changed")) received.push(performance.now());
        }
      }
    } catch {
      resolveReady(false);
    }
  })();
  return { received, close: () => ctrl.abort(), ready };
}

// ---------- preparación y limpieza ----------
const BUMP = 100_000;
type Saved = { productIds: number[]; lastNumber: number; isCalled: boolean };

async function cleanup(saved?: Saved) {
  if (saved) {
    // Restauración RELATIVA: se saca lo que sumó la prueba y se devuelve solo
    // lo que consumieron sus pedidos (los cancelados ya lo devolvieron). Así,
    // si mientras tanto hubo ventas reales, su descuento se respeta.
    await prisma.$executeRaw`
      with t as (
        select i.product_id, sum(i.qty)::int as q
        from pedidos.order_items i
        join pedidos.orders o on o.id = i.order_id
        where o.customer_name = ${NAME} and o.status <> 'cancelado'
        group by i.product_id
      )
      update pedidos.products p
         set stock = greatest(p.stock - ${BUMP}::int + coalesce(t.q, 0), 0)
        from unnest(${saved.productIds}::int[]) as x(id)
        left join t on t.product_id = x.id
       where p.id = x.id
    `;
  }
  const del = await prisma.orders.deleteMany({ where: { customer_name: NAME } });
  if (saved) {
    // Solo se vuelve atrás el contador si nadie hizo un pedido real mientras tanto.
    const [{ max }] = await prisma.$queryRaw<{ max: number | null }[]>`select max(number)::int as max from pedidos.orders`;
    if ((max ?? 0) <= saved.lastNumber) {
      await prisma.$queryRaw`select setval('pedidos.order_number_seq', ${Math.max(saved.lastNumber, 1)}::bigint, ${saved.isCalled}::boolean)`;
    } else {
      console.log("⚠ Hubo pedidos reales durante la prueba: el contador de números no se vuelve atrás.");
    }
  }
  return del.count;
}

async function main() {
  const left = await cleanup();
  if (left) console.log(`Se borraron ${left} pedidos de una prueba anterior que había quedado a medias.`);

  const health = await fetch(`${BASE}/api/health`).then((r) => r.json()).catch(() => null);
  if (!health?.ok) throw new Error(`El servidor en ${BASE} no responde bien en /api/health`);

  // No se estresa la base en plena fiesta: si hay pedidos reales en curso, se
  // corta (salvo STRESS_FORCE=1).
  const [{ reales }] = await prisma.$queryRaw<{ reales: number }[]>`
    select count(*)::int as reales from pedidos.orders
    where customer_name <> ${NAME} and status not in ('entregado', 'cancelado')`;
  if (reales > 0 && process.env.STRESS_FORCE !== "1") {
    throw new Error(
      `Hay ${reales} pedidos reales en curso: no corras la prueba durante la fiesta. ` +
        "Si igual querés hacerlo, usá STRESS_FORCE=1.",
    );
  }

  const catalog = (await listCatalog()).filter((p) => p.available);
  if (!catalog.length) throw new Error("No hay productos disponibles en la carta");
  const [seq] = await prisma.$queryRaw<{ last_value: number; is_called: boolean }[]>`
    select last_value::int, is_called from pedidos.order_number_seq`;
  const saved: Saved = {
    productIds: catalog.map((p) => p.id),
    lastNumber: seq.last_value,
    isCalled: seq.is_called,
  };
  // Stock de sobra durante la prueba (al final se resta exactamente esto).
  await prisma.$executeRaw`update pedidos.products set stock = stock + ${BUMP}::int where id = any(${saved.productIds}::int[])`;

  try {
    for (const n of LEVELS) await runLevel(n, catalog.map((p) => p.id));
  } finally {
    const removed = await cleanup(saved);
    console.log(`\nLimpieza: ${removed} pedidos de prueba borrados, stock y numeración restaurados.`);
    await stopListening();
    await disconnectDb();
  }
}

async function runLevel(n: number, productIds: number[]) {
  const t0 = performance.now();
  const extra: string[] = [];

  // 1) N celulares con el canal en vivo abierto
  const listeners = Array.from({ length: n }, () => openSse());
  const okSse = (await Promise.all(listeners.map((l) => Promise.race([l.ready, sleep(15000).then(() => false)])))).filter(Boolean).length;
  extra.push(`Canal en vivo: ${okSse}/${n} celulares conectados`);

  // 2) N clientes cargan la página y piden a la vez
  await Promise.all(Array.from({ length: n }, () => timed("GET /pedir", () => get("/pedir"))));
  const tokens: string[] = [];
  const tOrders = performance.now();
  await Promise.all(
    Array.from({ length: n }, async (_, i) => {
      const lines = Array.from({ length: 1 + (i % 3) }, (_, k) => ({
        productId: productIds[(i + k) % productIds.length],
        qty: 1 + ((i + k) % 2),
        removed: [],
        added: [],
        notes: "",
      }));
      const r = await timed("crear pedido", () =>
        createOrder({ customerName: NAME, payment: "efectivo", lines }),
      );
      if (r) tokens.push(r.token);
    }),
  );
  extra.push(`Pedidos: ${tokens.length}/${n} creados en ${((performance.now() - tOrders) / 1000).toFixed(1)} s`);

  // 3) Todos siguen su pedido a la vez (como cuando llega un aviso en vivo)
  await Promise.all(tokens.map((t) => timed("seguir pedido", () => getOrdersByTokens([t]))));
  // y la TV y las pantallas del staff se refrescan
  await Promise.all([
    ...Array.from({ length: Math.min(n, 50) }, () => timed("GET /pantalla", () => get("/pantalla"))),
    ...Array.from({ length: n }, () => timed("GET /api/health", () => get("/api/health"))),
  ]);

  // 4) El aviso en vivo: cuánto tarda en llegar a todos los celulares
  const before = listeners.map((l) => l.received.length);
  const tNotify = performance.now();
  const ids = (await listStaffOrders(["pendiente_pago"], { limit: 1000 })).filter((o) => o.customerName === NAME).map((o) => o.id);
  if (ids[0]) await acceptPayment(ids[0], "estres-finanzas");
  await sleep(5000);
  const delays = listeners
    .map((l, i) => l.received.slice(before[i]).find((t) => t >= tNotify))
    .filter((t): t is number => t !== undefined)
    .map((t) => t - tNotify);
  extra.push(
    `Aviso en vivo: llegó a ${delays.length}/${okSse} celulares; p50 ${pct(delays, 50).toFixed(0)} ms, máx ${Math.max(0, ...delays).toFixed(0)} ms`,
  );

  // 5) El staff lleva todo hasta entregado (finanzas → 3 cocineros → mostrador)
  const tFlow = performance.now();
  await pool(ids.slice(1), 2, (id) => timed("aceptar pago", () => acceptPayment(id, "estres-finanzas")));
  await pool(ids, 3, async (id) => {
    await timed("tomar en cocina", () => claimOrder(id, "Estrés", "estres-cocina"));
    await timed("marcar listo", () => markReady(id, "estres-cocina"));
  });
  await pool(ids, 2, (id) => timed("entregar", () => deliverOrder(id, "estres-mostrador")));
  const flowS = (performance.now() - tFlow) / 1000;
  extra.push(
    `Staff: ${ids.length} pedidos llevados a entregado en ${flowS.toFixed(1)} s (${(ids.length / flowS).toFixed(1)} pedidos/s con 1 finanzas + 3 cocina + 1 mostrador)`,
  );

  for (const l of listeners) l.close();
  report(n, performance.now() - t0, extra);
}

async function get(path: string) {
  const res = await fetch(`${BASE}${path}`, { redirect: "manual" });
  await res.arrayBuffer();
  if (res.status >= 500) throw new Error(`HTTP ${res.status}`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

main().catch(async (e) => {
  console.error("La prueba falló:", (e as Error).message);
  process.exit(1);
});
