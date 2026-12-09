"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { CartLine, CheckoutDraft, OrderStatus } from "@/lib/types";

// ---------- claves (versionadas) ----------
export const KEYS = {
  cart: "pedidos:v2:cart",
  checkout: "pedidos:v2:checkout",
  draft: "pedidos:v2:draft",
  view: "pedidos:v2:view",
  orders: "pedidos:v2:orders",
  mesaQr: "pedidos:v2:mesaqr",
  holdSession: "pedidos:v2:hold",
  held: "pedidos:v2:held",
} as const;

export const TOKENS_COOKIE = "pedidos_tokens";

// ---------- tipos persistidos ----------
export type View = "carta" | "carrito" | "checkout" | "seguimiento";
export type ViewState = { view: View; tab: "comida" | "bebida" };

export type SheetDraft = {
  productId: number;
  removed: string[];
  added: string[];
  notes: string;
  qty: number;
  lineId?: string;
};

export type OrderRef = {
  token: string;
  number: number;
  createdAt: string;
  lastStatus: OrderStatus | null;
  notifiedReady: boolean;
  finalAt?: number; // cuándo lo vimos en estado final (para limpiar a las 2 h)
};

// ---------- store mínimo sobre localStorage ----------
const listeners = new Set<() => void>();
const cache = new Map<string, { raw: string | null; value: unknown }>();
const memory = new Map<string, string>(); // si localStorage no está disponible

function emit() {
  listeners.forEach((l) => l());
}

function getRaw(key: string): string | null {
  if (memory.has(key)) return memory.get(key) ?? null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function setRaw(key: string, raw: string) {
  try {
    window.localStorage.setItem(key, raw);
    memory.delete(key);
  } catch {
    memory.set(key, raw);
  }
}

function removeRaw(key: string) {
  memory.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* sin acceso a localStorage */
  }
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

function read<T>(key: string, initial: T, sanitize: (v: unknown) => T): T {
  const raw = getRaw(key);
  const hit = cache.get(key);
  if (hit && hit.raw === raw) return hit.value as T;
  let value = initial;
  if (raw !== null) {
    try {
      value = sanitize(JSON.parse(raw));
    } catch {
      value = initial;
    }
  }
  cache.set(key, { raw, value });
  return value;
}

type Updater<T> = T | ((prev: T) => T);

// `initial` y `sanitize` deben ser constantes de módulo (referencias estables).
export function usePersistentState<T>(
  key: string,
  initial: T,
  sanitize: (v: unknown) => T,
): [T, (next: Updater<T>) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => read(key, initial, sanitize),
    () => initial,
  );
  const set = useCallback(
    (next: Updater<T>) => {
      const cur = read(key, initial, sanitize);
      const resolved =
        typeof next === "function" ? (next as (p: T) => T)(cur) : next;
      if (Object.is(resolved, cur)) return;
      if (resolved === null || resolved === undefined) removeRaw(key);
      else setRaw(key, JSON.stringify(resolved));
      emit();
    },
    [key, initial, sanitize],
  );
  return [value, set];
}

// true recién cuando el cliente hidrató (evita mismatches con localStorage)
export function useHydrated(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

// ---------- cookie espejo de tokens ----------
export function readTokenCookie(): string[] {
  try {
    const part = document.cookie
      .split("; ")
      .find((c) => c.startsWith(`${TOKENS_COOKIE}=`));
    if (!part) return [];
    return decodeURIComponent(part.slice(TOKENS_COOKIE.length + 1))
      .split(",")
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function writeTokenCookie(tokens: string[]) {
  try {
    document.cookie = `${TOKENS_COOKIE}=${encodeURIComponent(
      tokens.join(","),
    )}; max-age=86400; path=/; SameSite=Lax`;
  } catch {
    /* cookies bloqueadas */
  }
}

// ---------- sanitizadores ----------
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;
const strs = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

export const CART_INIT: CartLine[] = [];
export function sanitizeCart(v: unknown): CartLine[] {
  if (!Array.isArray(v)) return CART_INIT;
  return v.flatMap((x) => {
    if (!isObj(x)) return [];
    if (typeof x.lineId !== "string" || typeof x.productId !== "number")
      return [];
    const qty = typeof x.qty === "number" ? Math.max(1, Math.floor(x.qty)) : 1;
    return [
      {
        lineId: x.lineId,
        productId: x.productId,
        qty,
        removed: strs(x.removed),
        added: strs(x.added),
        notes: typeof x.notes === "string" ? x.notes : "",
      },
    ];
  });
}

export const CHECKOUT_INIT: CheckoutDraft = {
  customerName: "",
  tableLabel: "",
  payment: "efectivo",
  transferName: "",
};
export function sanitizeCheckout(v: unknown): CheckoutDraft {
  if (!isObj(v)) return CHECKOUT_INIT;
  return {
    customerName: typeof v.customerName === "string" ? v.customerName : "",
    tableLabel: typeof v.tableLabel === "string" ? v.tableLabel : "",
    payment: v.payment === "transferencia" ? "transferencia" : "efectivo",
    transferName: typeof v.transferName === "string" ? v.transferName : "",
  };
}

export const DRAFT_INIT: SheetDraft | null = null;
export function sanitizeDraft(v: unknown): SheetDraft | null {
  if (!isObj(v) || typeof v.productId !== "number") return null;
  return {
    productId: v.productId,
    removed: strs(v.removed),
    added: strs(v.added),
    notes: typeof v.notes === "string" ? v.notes.slice(0, 140) : "",
    qty:
      typeof v.qty === "number"
        ? Math.min(20, Math.max(1, Math.floor(v.qty)))
        : 1,
    lineId: typeof v.lineId === "string" ? v.lineId : undefined,
  };
}

export const VIEW_INIT: ViewState = { view: "carta", tab: "comida" };
const VIEWS: View[] = ["carta", "carrito", "checkout", "seguimiento"];
export const isView = (v: unknown): v is View =>
  typeof v === "string" && (VIEWS as string[]).includes(v);
export function sanitizeView(v: unknown): ViewState {
  if (!isObj(v)) return VIEW_INIT;
  return {
    view: isView(v.view) ? v.view : "carta",
    tab: v.tab === "bebida" ? "bebida" : "comida",
  };
}

export const ORDERS_INIT: OrderRef[] = [];
export function sanitizeOrders(v: unknown): OrderRef[] {
  if (!Array.isArray(v)) return ORDERS_INIT;
  return v.flatMap((x) => {
    if (!isObj(x) || typeof x.token !== "string") return [];
    return [
      {
        token: x.token,
        number: typeof x.number === "number" ? x.number : 0,
        createdAt:
          typeof x.createdAt === "string"
            ? x.createdAt
            : new Date().toISOString(),
        lastStatus:
          typeof x.lastStatus === "string"
            ? (x.lastStatus as OrderStatus)
            : null,
        notifiedReady: x.notifiedReady === true,
        finalAt: typeof x.finalAt === "number" ? x.finalAt : undefined,
      },
    ];
  });
}

export const STR_INIT = "";
export function sanitizeStr(v: unknown): string {
  return typeof v === "string" ? v : "";
}

// ---------- reservas de stock del carrito ----------
// id de este celular para sus reservas, y cuánto tiene reservado de cada
// producto según la última respuesta del servidor ({ "<productId>": qty }).
export type Held = Record<string, number>;
export const HELD_INIT: Held = {};
export function sanitizeHeld(v: unknown): Held {
  if (!v || typeof v !== "object" || Array.isArray(v)) return HELD_INIT;
  const out: Held = {};
  for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
    if (/^\d{1,9}$/.test(k) && Number.isInteger(n) && (n as number) > 0) out[k] = n as number;
  }
  return out;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function sanitizeSession(v: unknown): string {
  return typeof v === "string" && UUID_RE.test(v) ? v : "";
}

// uuid v4 al azar. crypto.randomUUID solo existe con https; getRandomValues
// también anda por http (p. ej. probando desde el celular en la red local).
export function newSessionId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
