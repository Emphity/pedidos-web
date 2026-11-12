"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import type { ClientOrderState } from "@/lib/types";
import {
  checkPin,
  endStaffSession,
  isStaff,
  startStaffSession,
} from "@/lib/session";
import { rateLimit } from "@/lib/rate-limit";
import { publish } from "@/lib/events";
import {
  createOrder,
  placeOrderSchema,
  deliverUnit,
  deliverWholeOrder,
  cancelOrder,
  confirmPayment,
  startItemPreparing,
  markItemReady,
  getOrderStates,
} from "@/lib/orders";

export type ActionResult =
  | { ok: true; code: string }
  | { ok: false; error: string };

export type LoginState = { error?: string };

async function clientKey(scope: string): Promise<string> {
  const store = await headers();
  const forwarded = store.get("x-forwarded-for") ?? "";
  const ip = forwarded.split(",")[0]?.trim();
  const ua = store.get("user-agent") ?? "";
  return `${scope}:${ip ?? "local"}:${ua.slice(0, 40)}`;
}

function fail(error: unknown): { ok: false; error: string } {
  if (error instanceof Error && error.message) {
    return { ok: false, error: error.message };
  }
  return { ok: false, error: "Algo salió mal, probá de nuevo" };
}

// Revalida todas las vistas del staff (panel y confirmación de pagos).
function revalidateStaffViews() {
  revalidatePath("/mozo");
  revalidatePath("/mozo/pagos");
}

export async function placeOrderAction(
  input: unknown,
): Promise<ActionResult> {
  try {
    if (!(await rateLimit(await clientKey("order"), 10, 60_000))) {
      return { ok: false, error: "Demasiados pedidos seguidos, esperá un momento" };
    }
    const parsed = placeOrderSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
    }
    const placed = createOrder(parsed.data);
    revalidateStaffViews();
    publish();
    return { ok: true, code: placed.code };
  } catch (error) {
    return fail(error);
  }
}

export async function savedStateAction(
  codes: unknown,
): Promise<Record<string, ClientOrderState>> {
  try {
    if (!(await rateLimit(await clientKey("state"), 120, 60_000))) {
      return {};
    }
    if (!Array.isArray(codes)) return {};
    return getOrderStates(codes.map(String));
  } catch {
    return {};
  }
}

export async function loginAction(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  try {
    if (!(await rateLimit(await clientKey("pin"), 5, 60_000))) {
      return { error: "Esperá un momento y volvé a probar" };
    }
    const pin = String(formData.get("pin") ?? "");
    if (!checkPin(pin)) {
      return { error: "PIN incorrecto" };
    }
  } catch {
    return { error: "No se pudo validar el PIN" };
  }
  await startStaffSession();
  revalidateStaffViews();
  return {};
}

export async function logoutAction(): Promise<void> {
  await endStaffSession();
  revalidateStaffViews();
}

async function assertStaff(): Promise<boolean> {
  if (!(await isStaff())) return false;
  if (!(await rateLimit(await clientKey("staff"), 120, 60_000))) return false;
  return true;
}

export async function deliverUnitAction(itemId: number): Promise<ActionResult> {
  try {
    if (!(await assertStaff())) {
      return { ok: false, error: "Sesión vencida, ingresá de nuevo" };
    }
    deliverUnit(itemId);
    revalidateStaffViews();
    publish();
    return { ok: true, code: "" };
  } catch (error) {
    return fail(error);
  }
}

export async function deliverWholeOrderAction(
  orderId: number,
): Promise<ActionResult> {
  try {
    if (!(await assertStaff())) {
      return { ok: false, error: "Sesión vencida, ingresá de nuevo" };
    }
    deliverWholeOrder(orderId);
    revalidateStaffViews();
    publish();
    return { ok: true, code: "" };
  } catch (error) {
    return fail(error);
  }
}

export async function cancelOrderAction(orderId: number): Promise<ActionResult> {
  try {
    if (!(await assertStaff())) {
      return { ok: false, error: "Sesión vencida, ingresá de nuevo" };
    }
    cancelOrder(orderId);
    revalidateStaffViews();
    publish();
    return { ok: true, code: "" };
  } catch (error) {
    return fail(error);
  }
}

export async function confirmPaymentAction(
  orderId: number,
): Promise<ActionResult> {
  try {
    if (!(await assertStaff())) {
      return { ok: false, error: "Sesión vencida, ingresá de nuevo" };
    }
    confirmPayment(orderId);
    revalidateStaffViews();
    publish();
    return { ok: true, code: "" };
  } catch (error) {
    return fail(error);
  }
}

export async function startItemPreparingAction(
  itemId: number,
): Promise<ActionResult> {
  try {
    if (!(await assertStaff())) {
      return { ok: false, error: "Sesión vencida, ingresá de nuevo" };
    }
    startItemPreparing(itemId);
    revalidateStaffViews();
    publish();
    return { ok: true, code: "" };
  } catch (error) {
    return fail(error);
  }
}

export async function markItemReadyAction(
  itemId: number,
): Promise<ActionResult> {
  try {
    if (!(await assertStaff())) {
      return { ok: false, error: "Sesión vencida, ingresá de nuevo" };
    }
    markItemReady(itemId);
    revalidateStaffViews();
    publish();
    return { ok: true, code: "" };
  } catch (error) {
    return fail(error);
  }
}
