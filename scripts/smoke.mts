// Prueba de humo del flujo completo contra la base real.
// Uso: pnpm db:smoke   (necesita migraciones aplicadas; crea y borra datos de prueba)
//  - Los datos de prueba se crean/borran con la conexión de admin.
//  - El flujo en sí corre con DATABASE_URL (rol de la app), como en producción.
import assert from "node:assert/strict";
import { connectAdmin } from "./_connect";
import { getSql } from "../src/lib/db";
import {
  acceptPayment,
  cancelOrder,
  claimOrder,
  createOrder,
  deliverOrder,
  getOrdersByTokens,
  listCatalog,
  listStaffOrders,
  markReady,
  rejectPayment,
  releaseOrder,
  resubmitTransfer,
  undoDeliverOrder,
  UserError,
} from "../src/lib/orders";

const admin = connectAdmin();
const created: number[] = [];
let productId = 0;

function step(name: string) {
  console.log(`- ${name}`);
}

async function stockOf(id: number): Promise<number> {
  const [row] = await admin<{ stock: number }[]>`select stock from pedidos.products where id = ${id}`;
  return row.stock;
}

async function expectUserError(promise: Promise<unknown>, contains: string) {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof UserError, `se esperaba UserError, llegó: ${String(error)}`);
    assert.ok(error.message.includes(contains), `mensaje inesperado: ${error.message}`);
    return;
  }
  assert.fail(`se esperaba un error que contenga "${contains}"`);
}

async function place(qty: number, payment: "efectivo" | "transferencia" = "efectivo") {
  const placed = await createOrder({
    customerName: "Smoke",
    tableLabel: "99",
    payment,
    transferName: payment === "transferencia" ? "Titular Smoke" : undefined,
    lines: [{ productId, qty, removed: ["lechuga"], added: ["cheddar"], notes: "bien cocida" }],
  });
  const views = await getOrdersByTokens([placed.token]);
  const view = views[placed.token];
  assert.ok(view, "el pedido debe poder consultarse por token");
  const [row] = await admin<{ id: number }[]>`select id from pedidos.orders where token = ${placed.token}::uuid`;
  created.push(row.id);
  return { ...placed, id: row.id, view };
}

async function main() {
  const [product] = await admin<{ id: number }[]>`
    insert into pedidos.products (name, price, category, ingredients, extras, stock, sort)
    values ('ZZ smoke test', 1000, 'comida', ${admin.array(["lechuga", "tomate"])}::text[],
            ${admin.array(["cheddar"])}::text[], 10, 9999)
    returning id
  `;
  productId = product.id;

  try {
    step("catálogo incluye el producto de prueba");
    const catalog = await listCatalog();
    assert.ok(catalog.some((p) => p.id === productId));

    step("crear pedido descuenta stock y calcula total");
    const a = await place(3);
    assert.equal(a.view.status, "pendiente_pago");
    assert.equal(a.view.total, 3000);
    assert.equal(a.view.lines[0].removed[0], "lechuga");
    assert.equal(await stockOf(productId), 7);

    step("validaciones: ingrediente inexistente, stock insuficiente, transferencia sin titular");
    await expectUserError(
      createOrder({
        customerName: "X", payment: "efectivo",
        lines: [{ productId, qty: 1, removed: ["pepino"], added: [], notes: "" }],
      }),
      "no lleva",
    );
    await expectUserError(
      createOrder({
        customerName: "X", payment: "efectivo",
        lines: [{ productId, qty: 50, removed: [], added: [], notes: "" }],
      }),
      "quedan solo",
    );
    await expectUserError(
      createOrder({
        customerName: "X", payment: "transferencia",
        lines: [{ productId, qty: 1, removed: [], added: [], notes: "" }],
      }),
      "titular",
    );
    assert.equal(await stockOf(productId), 7, "los intentos fallidos no tocan el stock");

    step("flujo feliz: aceptar -> tomar -> listo -> entregar -> deshacer");
    await acceptPayment(a.id, "Finanzas");
    await expectUserError(acceptPayment(a.id, "Finanzas"), "ya no está pendiente de pago");
    await claimOrder(a.id, "Juan", "Cocina");
    await expectUserError(claimOrder(a.id, "Pedro", "Cocina"), "ya lo tomó Juan");
    await releaseOrder(a.id, "Cocina");
    await claimOrder(a.id, "Pedro", "Cocina");
    await markReady(a.id, "Cocina");
    let ready = await listStaffOrders(["listo"]);
    assert.ok(ready.some((o) => o.id === a.id && o.claimedBy === "Pedro"));
    await deliverOrder(a.id, "Mostrador");
    await undoDeliverOrder(a.id, "Mostrador");
    await deliverOrder(a.id, "Mostrador");
    ready = await listStaffOrders(["entregado"], { order: "desc", limit: 50 });
    assert.ok(ready.some((o) => o.id === a.id && o.deliveredAt));

    step("rechazo y reenvío de transferencia");
    const b = await place(1, "transferencia");
    await rejectPayment(b.id, "No vemos la transferencia", "Finanzas");
    let view = (await getOrdersByTokens([b.token]))[b.token]!;
    assert.equal(view.status, "rechazado");
    assert.equal(view.rejectionReason, "No vemos la transferencia");
    await resubmitTransfer(b.token, "Otro Titular");
    view = (await getOrdersByTokens([b.token]))[b.token]!;
    assert.equal(view.status, "pendiente_pago");
    assert.equal(view.rejectionReason, null);

    step("cancelar devuelve el stock de todas las líneas");
    const before = await stockOf(productId);
    const c = await place(4);
    assert.equal(await stockOf(productId), before - 4);
    await acceptPayment(c.id, "Finanzas");
    await cancelOrder(c.id, "Finanzas");
    assert.equal(await stockOf(productId), before);
    await expectUserError(cancelOrder(c.id, "Finanzas"), "ya estaba cancelado");

    step("token inexistente devuelve null");
    const ghost = "00000000-0000-4000-8000-000000000000";
    assert.equal((await getOrdersByTokens([ghost]))[ghost], null);

    console.log("OK: el flujo completo funciona.");
  } finally {
    if (created.length) {
      await admin`delete from pedidos.orders where id = any(${admin.array(created)}::bigint[])`;
    }
    await admin`delete from pedidos.products where id = ${productId}`;
    await admin.end({ timeout: 5 });
    await getSql().end({ timeout: 5 });
  }
}

main().catch((error: unknown) => {
  console.error("Smoke falló:", error);
  process.exit(1);
});
