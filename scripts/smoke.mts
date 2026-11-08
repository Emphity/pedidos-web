import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dbPath = path.join(tmpdir(), "pedidos-smoke.db");
for (const suffix of ["", "-wal", "-shm"]) {
  try {
    rmSync(dbPath + suffix);
  } catch {
    // not there, fine
  }
}
process.env.DB_PATH = dbPath;

const { db } = await import("../src/lib/db");
const { products } = await import("../src/lib/schema");
const { createOrder, deliverUnit, deliverWholeOrder, cancelOrder, getActiveCodeStates, placeOrderSchema, listPanelOrders } = await import("../src/lib/orders");

const MENU = [
  { name: "Pancho clásico", description: "", price: 1800, toppings: ["mayonesa", "mostaza"], stock: 5, available: true },
  { name: "Empanada carne", description: "", price: 1500, toppings: [], stock: 10, available: true },
  { name: "Empanada pollo", description: "", price: 1500, toppings: [], stock: 0, available: true },
];

db.insert(products).values(MENU).run();

const pancho = db.select().from(products).all().find((p) => p.name === "Pancho clásico")!;
const carne = db.select().from(products).all().find((p) => p.name === "Empanada carne")!;
const pollo = db.select().from(products).all().find((p) => p.name === "Empanada pollo")!;

function tryOrder(input: unknown) {
  try {
    const parsed = placeOrderSchema.parse(input);
    return { ok: true as const, result: createOrder(parsed) };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "error" };
  }
}

let failures = 0;
function expect(name: string, cond: boolean) {
  console.log(cond ? `✓ ${name}` : `✗ ${name}`);
  if (!cond) failures += 1;
}

// 1. pedido normal con dos líneas del mismo producto con distinto aderezo
const placed = tryOrder({
  customer: "Martina",
  tableSection: "A",
  tableNumber: "2",
  payment: "efectivo",
  lines: [
    { productId: pancho.id, qty: 2, options: { mayonesa: true } },
    { productId: pancho.id, qty: 1, options: { mayonesa: false, mostaza: true } },
    { productId: carne.id, qty: 4, options: {} },
  ],
});
expect("1. pedido con líneas por aderezo se crea", placed.ok);
if (!placed.ok) process.exit(1);
const { code } = placed.result;

let stocks = db.select().from(products).all();
expect("2. stock de panchos baja de 5 a 2", stocks.find((p) => p.id === pancho.id)!.stock === 2);
expect("3. stock de empanadas baja de 10 a 6", stocks.find((p) => p.id === carne.id)!.stock === 6);

// 2. estado activo
let states = getActiveCodeStates([code]);
expect("4. el pedido está activo", states[code] === true);

// 3. producto agotado rechazado
const soldOut = tryOrder({
  customer: "Juan",
  tableSection: "B",
  tableNumber: "3",
  payment: "efectivo",
  lines: [{ productId: pollo.id, qty: 1, options: {} }],
});
expect("5. agotado rechazado", !soldOut.ok && soldOut.error.includes("agotó"));

// 4. excede stock de panchos (solo hay 2)
const tooMany = tryOrder({
  customer: "Ana",
  tableSection: "B",
  tableNumber: "4",
  payment: "transferencia",
  lines: [{ productId: pancho.id, qty: 3, options: {} }],
});
expect("6. exceso de stock rechazado", !tooMany.ok && tooMany.error.includes("Solo queda"));

// 5. entrega unitaria por línea
const items = db.select().from(orderItems).all().filter((i) => i.orderId === placed.result.id);
expect("7. hay 3 líneas", items.length === 3);
const panchoConMayonesa = items.find((i) => (i.options as Record<string, boolean>).mayonesa === true)!;
expect("8. la línea con mayonesa tiene 2 unidades", panchoConMayonesa.qty === 2);

deliverUnit(panchoConMayonesa.id);
let refreshed = db.select().from(orderItems).all().find((i) => i.id === panchoConMayonesa.id)!;
expect("9. entregada 1 de 2", refreshed.deliveredQty === 1);

states = getActiveCodeStates([code]);
expect("10. sigue activo con entrega parcial", states[code] === true);

// 6. entregar todo
deliverWholeOrder(placed.result.id);
refreshed = db.select().from(orderItems).all().find((i) => i.id === panchoConMayonesa.id)!;
expect("11. línea completa tras 'Pedido entregado'", refreshed.deliveredQty === 2);
states = getActiveCodeStates([code]);
expect("12. pedido entregado ya no está activo para el comensal", states[code] === false);

// 7. cancelar un pedido pendiente reintegra stock
const second = tryOrder({
  customer: "Pedro",
  tableSection: "C",
  tableNumber: "7",
  payment: "efectivo",
  lines: [{ productId: carne.id, qty: 4, options: {} }],
});
expect("13. segundo pedido creado", second.ok);
if (!second.ok) process.exit(1);
cancelOrder(second.result.id);
const buckets = listPanelOrders();
expect(
  "14b. panel: el cancelado está solo en Cancelados",
  buckets.cancelled.some((o) => o.code === second.result.code) &&
    !buckets.pending.some((o) => o.code === second.result.code) &&
    buckets.cancelled[0].cancelled === true,
);
stocks = db.select().from(products).all();
expect("14. cancelar reintegra las 4 empanadas", stocks.find((p) => p.id === carne.id)!.stock === 6);
states = getActiveCodeStates([second.result.code]);
expect("15. pedido cancelado inactivo", states[second.result.code] === false);

// 8. no se puede cancelar algo ya entregado
let cancelledTwice = false;
try {
  cancelOrder(placed.result.id);
} catch {
  cancelledTwice = true;
}
expect("16. cancelar entregado falla", cancelledTwice);

// 9. zod rechaza datos locos
const bad = tryOrder({
  customer: "",
  tableSection: "Sector 9",
  tableNumber: "1",
  payment: "cripto",
  lines: [],
});
expect("17. validación rechaza entrada inválida", !bad.ok);

import { orders, orderItems } from "../src/lib/schema";
const allOrders = db.select().from(orders).all();
expect("18. hay 2 pedidos totales", allOrders.length === 2);
const secondItems = db.select().from(orderItems).all().filter((i) => i.orderId === second.result.id);
expect("19. líneas del cancelado siguen para el detalle", secondItems.length === 1);

for (const suffix of ["", "-wal", "-shm"]) {
  try {
    rmSync(dbPath + suffix);
  } catch {
    // ignore
  }
}

if (failures > 0) process.exit(1);
console.log("\nSmoke test OK");
