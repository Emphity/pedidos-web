import { getSql } from "@/lib/db";

// Pub/sub en proceso + LISTEN de Postgres. El trigger de la base hace
// pg_notify('pedidos_cambios') en cada cambio de pedido, así que también se
// enteran las demás instancias del servidor. Si LISTEN no está disponible
// (p. ej. pooler en modo transacción) seguimos solo con el pub/sub local.

type Listener = () => void;

const g = globalThis as unknown as {
  __orderEventListeners?: Set<Listener>;
  __orderListenState?: { status: "idle" | "starting" | "on"; lastTry: number };
  __orderFireTimer?: ReturnType<typeof setTimeout>;
};

const listeners = (g.__orderEventListeners ??= new Set<Listener>());
const listenState = (g.__orderListenState ??= { status: "idle", lastTry: 0 });

const RETRY_MS = 30_000;

function dispatch(): void {
  // Junta ráfagas (publish local + NOTIFY de la base) en un solo aviso.
  if (g.__orderFireTimer) return;
  g.__orderFireTimer = setTimeout(() => {
    g.__orderFireTimer = undefined;
    for (const listener of listeners) {
      try {
        listener();
      } catch {
        // un oyente roto no frena a los demás
      }
    }
  }, 40);
}

function startListening(): void {
  if (listenState.status !== "idle") return;
  if (Date.now() - listenState.lastTry < RETRY_MS) return;
  listenState.status = "starting";
  listenState.lastTry = Date.now();
  let client;
  try {
    client = getSql();
  } catch (error) {
    listenState.status = "idle";
    console.error("[events] sin base de datos, solo pub/sub local:", (error as Error).message);
    return;
  }
  client
    .listen("pedidos_cambios", () => dispatch())
    .then(() => {
      listenState.status = "on";
    })
    .catch((error: unknown) => {
      listenState.status = "idle";
      console.error(
        "[events] LISTEN falló, solo pub/sub local (¿pooler en modo transacción?):",
        (error as Error).message,
      );
    });
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  startListening();
  return () => {
    listeners.delete(listener);
  };
}

// Dispara el aviso local tras una mutación.
export function publish(): void {
  dispatch();
}
