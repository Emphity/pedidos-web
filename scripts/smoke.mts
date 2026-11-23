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
const { products, orders, orderItems } = await import("../src/lib/schema");
const {
  createOrder,
  deliverUnit,
  deliverWholeOrder,
  cancelOrder,
  confirmPayment,
  lookupOrderForPayment,
  startItemPreparing,
  markItemReady,
  getOrderStates,
  placeOrderSchema,
  listPanelData,
} = await import("../src/lib/orders");

const MENU = [
  { name: "Pancho clásico", description: "", price: 1800, category: "comida" as const, toppings: ["mayonesa", "mostaza"], stock: 20, available: true },
  { name: "Empanada carne", description: "", price: 1500, category: "comida" as const, toppings: [], stock: 20, available: true },
  { name: "Empanada pollo", description: "", price: 1500, category: "comida" as const, toppings: [], stock: 0, available: true },
  { name: "Coca-Cola 500cc", description: "", price: 1500, category: "bebida" as const, toppings: [], stock: 20, available: true },
  { name: "Vaso", description: "", price: 0, category: "bebida" as const, toppings: [], stock: 9999, available: true },
];

db.insert(products).values(MENU).run();

const all = db.select().from(products).all();
const pancho = all.find((p) => p.name === "Pancho clásico")!;
const carne = all.find((p) => p.name === "Empanada carne")!;
const coca = all.find((p) => p.name === "Coca-Cola 500cc")!;
const vaso = all.find((p) => p.name === "Vaso")!;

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

// 1. pedido con comida, bebida y vasos
const placed = tryOrder({
  payment: "efectivo",
  lines: [
    { productId: pancho.id, qty: 2, options: { mayonesa: true } },
    { productId: pancho.id, qty: 1, options: { mayonesa: false, mostaza: true } },
    { productId: carne.id, qty: 4, options: {} },
    { productId: coca.id, qty: 1, options: {} },
    { productId: vaso.id, qty: 2, options: {} },
  ],
});
expect("1. pedido con comida, bebida y vasos se crea", placed.ok);
if (!placed.ok) process.exit(1);
const { code, id: orderId } = placed.result;

let stocks = db.select().from(products).all();
expect("2. stock de panchos baja de 20 a 17", stocks.find((p) => p.id === pancho.id)!.stock === 17);
expect("3. stock de empanadas baja de 20 a 16", stocks.find((p) => p.id === carne.id)!.stock === 16);
expect("4. stock de coca baja de 20 a 19", stocks.find((p) => p.id === coca.id)!.stock === 19);
expect("4b. stock de vasos baja de 9999 a 9997", stocks.find((p) => p.id === vaso.id)!.stock === 9997);

// 2. estado inicial: activo, sin pagar, no listo
let state = getOrderStates([code])[code];
expect("5. pedido activo", state.active === true);
expect("6. pedido sin pagar", state.paid === false);
expect("7. la bebida y los vasos aparecen listos para retirar", state.readyItems.some((l) => l.includes("Coca-Cola")) && state.readyItems.some((l) => l.includes("Vaso")));
expect("8. la comida aparece en preparación", state.preparingItems.length > 0);

// 3. no se puede marcar listo ni entregar sin pago
let failed = false;
try {
  const items = db.select().from(orderItems).all().filter((i) => i.orderId === orderId);
  markItemReady(items.find((i) => i.category === "comida")!.id);
} catch {
  failed = true;
}
expect("9. marcar listo sin pago falla", failed);
failed = false;
try {
  deliverUnit(db.select().from(orderItems).all().find((i) => i.orderId === orderId)!.id);
} catch {
  failed = true;
}
expect("10. entregar sin pago falla", failed);

// 4. no se puede empezar a preparar sin pago; el pago solo confirma, no avanza el estado
let buckets = listPanelData();
expect("11a. pedido sin pagar está en Por cobrar", buckets.unpaid.some((o) => o.code === code));
const firstComida = db
  .select()
  .from(orderItems)
  .all()
  .find((i) => i.orderId === orderId && i.category === "comida")!;
let failedStart = false;
try {
  startItemPreparing(firstComida.id);
} catch {
  failedStart = true;
}
expect("11b. empezar a preparar sin pago falla", failedStart);

confirmPayment(orderId);
state = getOrderStates([code])[code];
expect("11c. pago confirmado, sin empezar a preparar", state.paid === true && state.started === false);
buckets = listPanelData();
expect("12. pedido pagado: sus líneas siguen en En espera", buckets.lines.waiting.some((l) => l.orderCode === code));
expect("13. el pedido registra los vasos como línea (directo a Listo)", buckets.lines.ready.find((l) => l.orderCode === code && l.productName === "Vaso")?.qty === 2);

// 5. empezar a preparar una línea
startItemPreparing(firstComida.id);
state = getOrderStates([code])[code];
expect("13a. la línea empezó a prepararse", state.started === true);
buckets = listPanelData();
expect("13b. pedido pasa a Preparando", buckets.lines.preparing.some((l) => l.orderCode === code));

// 6. marcar comida lista (cada línea se arranca antes de marcarse lista)
const comidaItems = db
  .select()
  .from(orderItems)
  .all()
  .filter((i) => i.orderId === orderId && i.category === "comida");
for (const item of comidaItems) {
  startItemPreparing(item.id);
  markItemReady(item.id);
}
state = getOrderStates([code])[code];
expect("14. todo listo tras marcar la comida", state.fullyReady === true);

buckets = listPanelData();
expect("15. pedido pasa a Para retirar", buckets.lines.ready.some((l) => l.orderCode === code));

// 7. entrega parcial: una coca
const cocaItem = db
  .select()
  .from(orderItems)
  .all()
  .find((i) => i.orderId === orderId && i.category === "bebida")!;
deliverUnit(cocaItem.id);
expect("16. coca entregada 1 de 1", cocaItem.qty === 1 && db.select().from(orderItems).all().find((i) => i.id === cocaItem.id)!.deliveredQty === 1);

// 8. entregar todo
deliverWholeOrder(orderId);
state = getOrderStates([code])[code];
expect("17. pedido entregado ya no está activo", state.active === false);

// 9. cancelar un pedido sin pagar reintegra stock
const second = tryOrder({
  payment: "transferencia",
  lines: [{ productId: carne.id, qty: 4, options: {} }],
});
expect("18. segundo pedido creado", second.ok);
if (!second.ok) process.exit(1);
cancelOrder(second.result.id);
buckets = listPanelData();
expect(
  "19. panel: el cancelado está solo en Cancelados",
  buckets.cancelled.some((o) => o.code === second.result.code) &&
    !buckets.unpaid.some((o) => o.code === second.result.code) &&
    !buckets.lines.waiting.some((l) => l.orderCode === second.result.code) &&
    buckets.cancelled[0].cancelled === true,
);
stocks = db.select().from(products).all();
expect("20. cancelar reintegra las 4 empanadas", stocks.find((p) => p.id === carne.id)!.stock === 16);
expect("21. pedido cancelado inactivo", getOrderStates([second.result.code])[second.result.code].active === false);

// 10. no se puede cancelar algo ya entregado
let cancelledTwice = false;
try {
  cancelOrder(orderId);
} catch {
  cancelledTwice = true;
}
expect("22. cancelar entregado falla", cancelledTwice);

// 11. zod rechaza datos locos
const bad = tryOrder({
  payment: "cripto",
  lines: [],
});
expect("23. validación rechaza entrada inválida", !bad.ok);

// 12. bebida sola: los ítems nacen listos y el pedido va directo a Para retirar al pagarse
const soloBebida = tryOrder({
  payment: "efectivo",
  lines: [{ productId: coca.id, qty: 1, options: {} }],
});
if (!soloBebida.ok) process.exit(1);
confirmPayment(soloBebida.result.id);
const soloState = getOrderStates([soloBebida.result.code])[soloBebida.result.code];
expect("24. pedido de solo bebidas tiene los ítems listos", soloState.fullyReady === true && soloState.readyItems.length === 1);
expect("24b. pedido de solo bebidas pasa a Para retirar tras el pago", listPanelData().lines.ready.some((l) => l.orderCode === soloBebida.result.code));

// 13. kanban por productos
// Primero verificamos el estado antes de crear nuevos pedidos
// (el pedido original ya fue entregado en tests anteriores)
const order2 = tryOrder({
  payment: "efectivo",
  lines: [
    { productId: pancho.id, qty: 2, options: {} },
    { productId: carne.id, qty: 1, options: {} },
  ],
});
if (!order2.ok) process.exit(1);
confirmPayment(order2.result.id);

const order3 = tryOrder({
  payment: "transferencia",
  lines: [{ productId: pancho.id, qty: 3, options: {} }],
});
if (!order3.ok) process.exit(1);
confirmPayment(order3.result.id);

const kanban1 = listPanelData().lines;
expect("25a. kanban: panchos en espera (2 líneas)", kanban1.waiting.filter((l) => l.productName === "Pancho clásico").length === 2);
expect("25b. kanban: empanadas en espera (1 línea)", kanban1.waiting.filter((l) => l.productName === "Empanada carne").length === 1);
expect("25c. kanban: no hay líneas de comida preparando aún", kanban1.preparing.length === 0);
expect("25d. kanban: solo hay bebidas listas (no comida)", kanban1.ready.every((l) => l.category === "bebida"));

// Empezar a preparar panchos
const panchoItem = db.select().from(orderItems).all().find(
  (i) => i.orderId === order2.result.id && i.productName === "Pancho clásico"
)!;
startItemPreparing(panchoItem.id);

const kanban2 = listPanelData().lines;
expect("25e. kanban: 1 línea de panchos pasa a preparando", kanban2.preparing.some((l) => l.productName === "Pancho clásico"));
expect("25f. kanban: empanadas siguen en espera", kanban2.waiting.some((l) => l.productName === "Empanada carne"));

// Marcar panchos del order2 como listos y empezar+marcar los del order3
markItemReady(panchoItem.id);
const panchoItem2 = db.select().from(orderItems).all().find(
  (i) => i.orderId === order3.result.id && i.productName === "Pancho clásico"
)!;
startItemPreparing(panchoItem2.id);
markItemReady(panchoItem2.id);

const kanban3 = listPanelData().lines;
expect("25g. kanban: 2 líneas de panchos listas", kanban3.ready.filter((l) => l.productName === "Pancho clásico").length === 2);

// Verificar que las bebidas aparecen en "Listo"
expect("25h. kanban: las bebidas aparecen en Listo", kanban3.ready.some((l) => l.category === "bebida" && l.productName === "Coca-Cola 500cc"));

const allOrders = db.select().from(orders).all();
expect("26. hay 5 pedidos totales", allOrders.length === 5);

// 14. búsqueda por código para el panel de pagos
const unpaidEfectivo = tryOrder({
  payment: "efectivo",
  lines: [{ productId: coca.id, qty: 2, options: {} }],
});
if (!unpaidEfectivo.ok) process.exit(1);
const unpaidTransfer = tryOrder({
  payment: "transferencia",
  lines: [{ productId: carne.id, qty: 1, options: {} }],
});
if (!unpaidTransfer.ok) process.exit(1);

const foundEfectivo = lookupOrderForPayment(unpaidEfectivo.result.code);
expect(
  "27a. búsqueda encuentra pedido impago en efectivo",
  foundEfectivo.status === "pendiente" &&
    foundEfectivo.order.code === unpaidEfectivo.result.code &&
    foundEfectivo.order.payment === "efectivo" &&
    foundEfectivo.order.totalOrdered === 3000,
);
expect(
  "27b. búsqueda ignora mayúsculas/minúsculas",
  lookupOrderForPayment(unpaidEfectivo.result.code.toLowerCase()).status ===
    "pendiente",
);
const foundTransfer = lookupOrderForPayment(unpaidTransfer.result.code);
expect(
  "27c. búsqueda detecta pedido de transferencia",
  foundTransfer.status === "pendiente" &&
    foundTransfer.order.payment === "transferencia",
);
// El "1" no existe en el alfabeto de códigos: nunca colisiona.
expect(
  "27d. búsqueda de código inexistente",
  lookupOrderForPayment("1ABC").status === "inexistente",
);
expect(
  "27e. búsqueda de código incompleto",
  lookupOrderForPayment("AB").status === "inexistente",
);

confirmPayment(unpaidEfectivo.result.id);
expect(
  "27f. pedido cobrado no figura como pendiente",
  lookupOrderForPayment(unpaidEfectivo.result.code).status === "pagado",
);

cancelOrder(unpaidTransfer.result.id);
expect(
  "27g. pedido cancelado se informa",
  lookupOrderForPayment(unpaidTransfer.result.code).status === "cancelado",
);

for (const suffix of ["", "-wal", "-shm"]) {
  try {
    rmSync(dbPath + suffix);
  } catch {
    // ignore
  }
}

if (failures > 0) process.exit(1);
console.log("\nSmoke test OK");
