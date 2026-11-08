import "server-only";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";

const COOKIE_NAME = "pedido_staff";

function staffPin(): string {
  return process.env.STAFF_PIN ?? "2468";
}

function sessionToken(): string {
  return createHash("sha256").update(`staff:${staffPin()}`).digest("hex");
}

export function checkPin(pin: string): boolean {
  return pin.trim() === staffPin();
}

export async function isStaff(): Promise<boolean> {
  const store = await cookies();
  return store.get(COOKIE_NAME)?.value === sessionToken();
}

export async function startStaffSession(): Promise<void> {
  const store = await cookies();
  store.set(COOKIE_NAME, sessionToken(), {
    httpOnly: true,
    sameSite: "strict",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}

export async function endStaffSession(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}
