"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { buffetOpen, BUFFET_OPENS_LABEL } from "@/lib/config";
import type {
  ActionResult,
  ClientOrderView,
  PlaceOrderInput,
  PlaceOrderResult,
  StaffRole,
  StaffSession,
  StockItem,
  SyncCartResult,
} from "@/lib/types";
import {
  ROLE_HOME,
  endStaffSession,
  getStaffSession,
  loginWithPin,
  invalidateStaffCache,
  startStaffSession,
} from "@/lib/session";
import { rateLimit } from "@/lib/rate-limit";
import { publish, publishStock } from "@/lib/events";
import { getStockCached, startHoldSweeper, syncCartHolds } from "@/lib/stock";
import {
  adjustStock,
  createAdjustment,
  createStaffUser,
  reopenAdjustment,
  saveProduct,
  settleAdjustment,
  updateStaffUser,
} from "@/lib/admin";
import {
  UserError,
  acceptPayment,
  cancelOrder,
  cancelOrderByToken,
  claimOrder,
  createManualOrder,
  createOrder,
  deliverOrder,
  getOrdersByTokens,
  isUuid,
  markReady,
  rejectPayment,
  releaseOrder,
  resubmitTransfer,
  setProductAvailability,
  undoDeliverOrder,
} from "@/lib/orders";

export type LoginState = { error?: string; redirectTo?: string };

const GENERIC_ERROR = "Algo salió mal, probá de nuevo en unos segundos";
const SESSION_EXPIRED = "Tu sesión venció, ingresá de nuevo con tu PIN";

async function clientKey(scope: string): Promise<string> {
  const store = await headers();
  const forwarded = store.get("x-forwarded-for") ?? "";
  const ip = forwarded.split(",")[0]?.trim() || store.get("x-real-ip") || "local";
  const ua = store.get("user-agent") ?? "";
  return `${scope}:${ip}:${ua.slice(0, 40)}`;
}

function failure(error: unknown): { ok: false; error: string } {
  if (error instanceof UserError) return { ok: false, error: error.message };
  console.error("[actions]", error);
  return { ok: false, error: GENERIC_ERROR };
}

// Todas las vistas del staff y la pantalla pública dependen de los pedidos.
function revalidateViews(): void {
  for (const path of ["/finanzas", "/cocina", "/mostrador", "/pantalla", "/staff", "/admin", "/pedir"]) {
    revalidatePath(path);
  }
}

// ---------------------------------------------------------------------
// Cliente (sin cuenta, identificado por token)
// ---------------------------------------------------------------------
export async function placeOrderAction(input: PlaceOrderInput): Promise<PlaceOrderResult> {
  try {
    if (!rateLimit(await clientKey("order"), 6, 60_000)) {
      return { ok: false, error: "Mandaste varios pedidos seguidos, esperá un minuto y probá de nuevo" };
    }
    if (!buffetOpen()) {
      return { ok: false, error: `El buffet se habilita a las ${BUFFET_OPENS_LABEL} hs. Probá de nuevo a esa hora.` };
    }
    const placed = await createOrder(input);
    revalidateViews();
    publish();
    publishStock();
    return { ok: true, token: placed.token, number: placed.number };
  } catch (error) {
    return failure(error);
  }
}

// Deja reservado en la base lo que hay en el carrito (y libera lo que se sacó).
// Devuelve, para cada producto, cuánto quedó reservado y cuánto queda libre.
export async function syncCartAction(
  session: string,
  wanted: Record<string, number>,
): Promise<SyncCartResult> {
  try {
    startHoldSweeper();
    if (!rateLimit(await clientKey("cart"), 180, 60_000)) {
      return { ok: false, error: "Demasiados cambios seguidos, esperá un momento" };
    }
    const items = await syncCartHolds(String(session), wanted);
    publishStock();
    return { ok: true, items };
  } catch (error) {
    return failure(error);
  }
}

// Lo que queda de cada producto (compartido entre todos los celulares).
export async function getStockAction(): Promise<StockItem[] | null> {
  try {
    if (!rateLimit(await clientKey("stock"), 120, 60_000)) return null;
    return await getStockCached();
  } catch (error) {
    console.error("[actions] stock", error);
    return null;
  }
}

export async function trackOrdersAction(
  tokens: string[],
): Promise<Record<string, ClientOrderView | null>> {
  try {
    if (!rateLimit(await clientKey("track"), 240, 60_000)) return {};
    if (!Array.isArray(tokens)) return {};
    const valid = tokens
      .filter((t): t is string => typeof t === "string" && isUuid(t))
      .slice(0, 10);
    return await getOrdersByTokens(valid);
  } catch (error) {
    console.error("[actions] trackOrders", error);
    return {};
  }
}

export async function resubmitTransferAction(
  token: string,
  transferName: string,
): Promise<ActionResult> {
  try {
    if (!rateLimit(await clientKey("resubmit"), 20, 60_000)) {
      return { ok: false, error: "Demasiados intentos, esperá un momento" };
    }
    await resubmitTransfer(String(token), String(transferName ?? ""));
    revalidateViews();
    publish();
    publishStock();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

export async function cancelMyOrderAction(token: string): Promise<ActionResult> {
  try {
    if (!rateLimit(await clientKey("cancel"), 20, 60_000)) {
      return { ok: false, error: "Demasiados intentos, esperá un momento" };
    }
    await cancelOrderByToken(String(token));
    revalidateViews();
    publish();
    publishStock();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

// ---------------------------------------------------------------------
// Sesión del staff
// ---------------------------------------------------------------------
function safeNext(next: unknown): string | null {
  if (typeof next !== "string") return null;
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return null;
  return next;
}

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  try {
    // Tope por cliente + tope global (X-Forwarded-For se puede falsear).
    if (
      !rateLimit(await clientKey("pin"), 6, 60_000) ||
      !rateLimit("pin:global", 30, 60_000)
    ) {
      return { error: "Probaste muchas veces, esperá un minuto y volvé a intentar" };
    }
    const pin = String(formData.get("pin") ?? "");
    if (!pin.trim()) return { error: "Ingresá tu PIN" };
    const session = await loginWithPin(pin);
    if (!session) return { error: "PIN incorrecto, revisalo y probá de nuevo" };
    await startStaffSession(session);
    revalidateViews();
    return { redirectTo: safeNext(formData.get("next")) ?? ROLE_HOME[session.role] };
  } catch (error) {
    console.error("[actions] login", error);
    return { error: "No pudimos validar el PIN, probá de nuevo en unos segundos" };
  }
}

export async function logoutAction(): Promise<void> {
  await endStaffSession();
  revalidateViews();
}

// ---------------------------------------------------------------------
// Acciones del staff: sesión + rol (admin pasa) + auditoría por nombre
// ---------------------------------------------------------------------
async function staffAction(
  roles: StaffRole[],
  run: (session: StaffSession) => Promise<void>,
): Promise<ActionResult> {
  try {
    const session = await getStaffSession();
    if (!session) return { ok: false, error: SESSION_EXPIRED };
    if (session.role !== "admin" && !roles.includes(session.role)) {
      return { ok: false, error: "Tu usuario no tiene permiso para hacer esto" };
    }
    if (!rateLimit(`staff:${session.userId}`, 240, 60_000)) {
      return { ok: false, error: "Demasiadas acciones seguidas, esperá un momento" };
    }
    await run(session);
    revalidateViews();
    publish();
    publishStock();
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

export async function acceptPaymentAction(orderId: number): Promise<ActionResult> {
  return staffAction(["finanzas"], (s) => acceptPayment(orderId, s.name));
}

export async function rejectPaymentAction(orderId: number, reason: string): Promise<ActionResult> {
  return staffAction(["finanzas"], (s) => rejectPayment(orderId, reason, s.name));
}

export async function claimOrderAction(orderId: number, cookName: string): Promise<ActionResult> {
  return staffAction(["cocina"], (s) => claimOrder(orderId, cookName, s.name));
}

export async function releaseOrderAction(orderId: number): Promise<ActionResult> {
  return staffAction(["cocina"], (s) => releaseOrder(orderId, s.name));
}

export async function markReadyAction(orderId: number): Promise<ActionResult> {
  return staffAction(["cocina"], (s) => markReady(orderId, s.name));
}

export async function deliverOrderAction(orderId: number): Promise<ActionResult> {
  return staffAction(["mostrador"], (s) => deliverOrder(orderId, s.name));
}

export async function undoDeliverAction(orderId: number): Promise<ActionResult> {
  return staffAction(["mostrador"], (s) => undoDeliverOrder(orderId, s.name));
}

export async function cancelOrderAction(orderId: number): Promise<ActionResult> {
  return staffAction(["finanzas"], (s) => cancelOrder(orderId, s.name));
}

export async function setProductAvailabilityAction(
  productId: number,
  available: boolean,
): Promise<ActionResult> {
  return staffAction(["finanzas"], () => setProductAvailability(productId, Boolean(available)));
}

// Plan de contingencia: cargar un pedido que se tomó en papel.
export async function placeManualOrderAction(
  input: unknown,
): Promise<{ ok: true; number: number } | { ok: false; error: string }> {
  let number = 0;
  const res = await staffAction(["finanzas"], async (s) => {
    ({ number } = await createManualOrder(input, s.name));
  });
  return res.ok ? { ok: true, number } : res;
}

// ---------------------------------------------------------------------
// Administración (solo admin): carta, stock y accesos
// ---------------------------------------------------------------------
export async function saveProductAction(input: unknown, id?: number): Promise<ActionResult> {
  return staffAction([], async () => {
    await saveProduct(input, id);
  });
}

export async function adjustStockAction(productId: number, delta: number): Promise<ActionResult> {
  return staffAction([], async () => {
    await adjustStock(productId, delta);
  });
}

export async function createStaffUserAction(input: unknown): Promise<ActionResult> {
  return staffAction([], async () => {
    await createStaffUser(input);
    invalidateStaffCache();
  });
}

export async function updateStaffUserAction(id: number, input: unknown): Promise<ActionResult> {
  return staffAction([], async (s) => {
    await updateStaffUser(id, input, s.userId);
    // Desactivar o cambiar el PIN corta la sesión abierta de esa persona ya.
    invalidateStaffCache();
  });
}

// ---------------------------------------------------------------------
// Diferencias de plata (finanzas): pagó de más / de menos
// ---------------------------------------------------------------------
export async function createAdjustmentAction(input: unknown): Promise<ActionResult> {
  return staffAction(["finanzas"], async (s) => {
    await createAdjustment(input, s.name);
  });
}

export async function settleAdjustmentAction(id: number): Promise<ActionResult> {
  return staffAction(["finanzas"], (s) => settleAdjustment(id, s.name));
}

export async function reopenAdjustmentAction(id: number): Promise<ActionResult> {
  return staffAction(["finanzas"], () => reopenAdjustment(id));
}
