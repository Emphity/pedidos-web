"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import type {
  ActionResult,
  ClientOrderView,
  PlaceOrderInput,
  PlaceOrderResult,
  StaffRole,
  StaffSession,
} from "@/lib/types";
import {
  ROLE_HOME,
  endStaffSession,
  getStaffSession,
  loginWithPin,
  startStaffSession,
} from "@/lib/session";
import { rateLimit } from "@/lib/rate-limit";
import { publish } from "@/lib/events";
import { paymentInfoIncomplete } from "@/components/cliente/pago-info";
import {
  UserError,
  acceptPayment,
  cancelOrder,
  cancelOrderByToken,
  claimOrder,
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
  for (const path of ["/finanzas", "/cocina", "/mostrador", "/pantalla", "/staff"]) {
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
    // Sin datos bancarios cargados no se aceptan transferencias (también del lado servidor).
    if (
      input && typeof input === "object" &&
      (input as { payment?: unknown }).payment === "transferencia" &&
      paymentInfoIncomplete()
    ) {
      return { ok: false, error: "Por ahora solo se puede pagar en efectivo, en la mesa de finanzas" };
    }
    const placed = await createOrder(input);
    revalidateViews();
    publish();
    return { ok: true, token: placed.token, number: placed.number };
  } catch (error) {
    return failure(error);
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
