import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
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

// k = huella del PIN del usuario al entrar. Si después se le cambia el PIN o
// se lo desactiva, la huella deja de coincidir y la sesión se corta.
type Payload = { userId: number; name: string; role: StaffRole; exp: number; k: string };
type SessionWithKey = StaffSession & { key: string };

const pinKey = (pinHash: string) =>
  createHash("sha256").update(pinHash).digest("base64url").slice(0, 16);

function encode(session: SessionWithKey): string {
  const payload: Payload = {
    userId: session.userId,
    name: session.name,
    role: session.role,
    k: session.key,
    exp: Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

function decode(value: string): SessionWithKey | null {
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
      typeof p.k !== "string" ||
      !(p.role in ROLE_HOME) ||
      p.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return { userId: p.userId, name: p.name, role: p.role, key: p.k };
  } catch {
    return null;
  }
}

// Busca al usuario activo cuyo PIN coincide. Compara contra todos para no
// filtrar por tiempo cuál existe.
export async function loginWithPin(pin: string): Promise<SessionWithKey | null> {
  const clean = pin.trim();
  if (!clean || clean.length > 64) return null;
  const users = await prisma.staff_users.findMany({
    where: { active: true },
    select: { id: true, name: true, role: true, pin_hash: true },
    orderBy: { id: "asc" },
  });
  let found: SessionWithKey | null = null;
  for (const u of users) {
    const ok = await verifyPin(clean, u.pin_hash);
    if (ok && !found) {
      found = { userId: u.id, name: u.name, role: u.role, key: pinKey(u.pin_hash) };
    }
  }
  return found;
}

// ---------------------------------------------------------------------
// Usuarios activos en memoria (id -> huella del PIN), compartidos por todo el
// servidor. Se releen cada 10 s con UNA consulta, y al instante cuando el
// admin cambia un usuario (invalidateStaffCache). Si la base no responde se
// sigue con la última lista conocida: un corte de la base no deja al staff
// afuera.
// ---------------------------------------------------------------------
const STAFF_TTL_MS = 10_000;
type StaffKeys = Map<number, string>;
const gs = globalThis as unknown as {
  __staffActive?: { at: number; keys: StaffKeys | null; pending: Promise<StaffKeys | null> | null };
};
const staffCache = (gs.__staffActive ??= { at: 0, keys: null, pending: null });

export function invalidateStaffCache(): void {
  staffCache.at = 0;
  staffCache.pending = null;
}

async function activeStaffKeys(): Promise<StaffKeys | null> {
  if (staffCache.keys && Date.now() - staffCache.at < STAFF_TTL_MS) return staffCache.keys;
  if (!staffCache.pending) {
    const p: Promise<StaffKeys | null> = prisma.staff_users
      .findMany({ where: { active: true }, select: { id: true, pin_hash: true } })
      .then((rows) => {
        const keys: StaffKeys = new Map(rows.map((u) => [u.id, pinKey(u.pin_hash)]));
        staffCache.keys = keys;
        staffCache.at = Date.now();
        return keys;
      })
      .catch((error: unknown) => {
        console.error("[session] no se pudo leer el staff, sigo con la última lista:", (error as Error).message);
        return staffCache.keys;
      })
      .finally(() => {
        if (staffCache.pending === p) staffCache.pending = null;
      });
    staffCache.pending = p;
  }
  return staffCache.pending;
}

export async function getStaffSession(): Promise<StaffSession | null> {
  const store = await cookies();
  const value = store.get(COOKIE_NAME)?.value;
  if (!value) return null;
  let session: SessionWithKey | null;
  try {
    session = decode(value);
  } catch {
    return null;
  }
  if (!session) return null;
  const keys = await activeStaffKeys();
  // Sin lista (la base nunca respondió) se confía en la cookie firmada.
  if (keys && keys.get(session.userId) !== session.key) return null;
  return { userId: session.userId, name: session.name, role: session.role };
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

export async function startStaffSession(session: SessionWithKey): Promise<void> {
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
