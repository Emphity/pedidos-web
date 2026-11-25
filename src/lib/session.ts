import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { sql } from "@/lib/db";
import { verifyPin } from "@/lib/pin";
import type { StaffRole, StaffSession } from "@/lib/types";

export { hashPin } from "@/lib/pin";

const COOKIE_NAME = "pedido_staff";
const MAX_AGE_SECONDS = 60 * 60 * 12;

export const ROLE_HOME: Record<StaffRole, string> = {
  admin: "/staff",
  finanzas: "/finanzas",
  cocina: "/cocina",
  mostrador: "/mostrador",
};

let warnedDerivedSecret = false;

function secret(): string {
  const explicit = process.env.SESSION_SECRET;
  if (explicit) return explicit;
  const pin = process.env.STAFF_PIN;
  // En producción no se deriva del PIN: un PIN corto permitiría forjar sesiones.
  if (pin && process.env.NODE_ENV !== "production") {
    if (!warnedDerivedSecret) {
      warnedDerivedSecret = true;
      console.warn(
        "[session] Falta SESSION_SECRET: se deriva de STAFF_PIN. Definí SESSION_SECRET en el entorno.",
      );
    }
    return createHash("sha256").update(`pedidos-session:${pin}`).digest("hex");
  }
  throw new Error("Falta SESSION_SECRET (secreto para firmar la sesión del staff).");
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

type Payload = { userId: number; name: string; role: StaffRole; exp: number };

function encode(session: StaffSession): string {
  const payload: Payload = {
    ...session,
    exp: Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

function decode(value: string): StaffSession | null {
  const [body, mac] = value.split(".");
  if (!body || !mac) return null;
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Payload;
    if (
      typeof p.userId !== "number" ||
      typeof p.name !== "string" ||
      typeof p.exp !== "number" ||
      !(p.role in ROLE_HOME) ||
      p.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return { userId: p.userId, name: p.name, role: p.role };
  } catch {
    return null;
  }
}

// Busca al usuario activo cuyo PIN coincide. Compara contra todos para no
// filtrar por tiempo cuál existe.
export async function loginWithPin(pin: string): Promise<StaffSession | null> {
  const clean = pin.trim();
  if (!clean || clean.length > 64) return null;
  const users = await sql<{ id: number; name: string; role: StaffRole; pin_hash: string }[]>`
    select id, name, role::text as role, pin_hash
    from pedidos.staff_users
    where active
    order by id
  `;
  let found: StaffSession | null = null;
  for (const u of users) {
    const ok = await verifyPin(clean, u.pin_hash);
    if (ok && !found) found = { userId: u.id, name: u.name, role: u.role };
  }
  return found;
}

export async function getStaffSession(): Promise<StaffSession | null> {
  const store = await cookies();
  const value = store.get(COOKIE_NAME)?.value;
  if (!value) return null;
  try {
    return decode(value);
  } catch {
    return null;
  }
}

export async function requireStaff(
  roles: StaffRole[],
  nextPath: string,
): Promise<StaffSession> {
  const session = await getStaffSession();
  if (!session || (session.role !== "admin" && !roles.includes(session.role))) {
    redirect(`/staff?next=${encodeURIComponent(nextPath)}`);
  }
  return session;
}

export async function startStaffSession(session: StaffSession): Promise<void> {
  const store = await cookies();
  // "secure" solo si la página llegó por HTTPS: con next start en la red local
  // (http://192.168.x.x) una cookie secure no se guarda y el staff no podría entrar.
  const h = await headers();
  const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim();
  store.set(COOKIE_NAME, encode(session), {
    httpOnly: true,
    sameSite: "lax",
    secure: proto === "https",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function endStaffSession(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}
