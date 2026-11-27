import pg from "pg";
import { listenUrl, pgConfig } from "@/lib/db";

// Pub/sub en proceso + LISTEN de Postgres. El trigger de la base hace
// pg_notify('pedidos_cambios') en cada cambio de pedido, así que también se
// enteran las demás instancias del servidor. Si LISTEN no está disponible
// (p. ej. pooler en modo transacción) seguimos solo con el pub/sub local.

type Listener = () => void;

const g = globalThis as unknown as {
  __orderEventListeners?: Set<Listener>;
  __orderListenState?: { status: "idle" | "starting" | "on"; lastTry: number };
  __orderFireTimer?: ReturnType<typeof setTimeout>;
  __orderListenClient?: pg.Client;
};

const listeners = (g.__orderEventListeners ??= new Set<Listener>());
const listenState = (g.__orderListenState ??= { status: "idle", lastTry: 0 });

const RETRY_MS = 30_000;
const RETRY_MIN_MS = 2_000;
let retryDelay = RETRY_MIN_MS;

// Reintenta LISTEN sola, con espera creciente (2 s, 4 s, 8 s… hasta 30 s),
// mientras haya alguien escuchando.
function scheduleRetry(): void {
  const delay = retryDelay;
  retryDelay = Math.min(retryDelay * 2, RETRY_MS);
  listenState.lastTry = 0;
  setTimeout(() => {
    if (listeners.size > 0) startListening();
  }, delay);
}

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
  let url: string;
  try {
    url = listenUrl();
  } catch (error) {
    listenState.status = "idle";
    console.error("[events] sin base de datos, solo pub/sub local:", (error as Error).message);
    return;
  }
  // Una conexión dedicada (fuera del pool de Prisma) que solo escucha.
  const { connectionString, ssl, connectionTimeoutMillis, application_name } = pgConfig(url, 1);
  const client = new pg.Client({ connectionString, ssl, connectionTimeoutMillis, application_name });
  g.__orderListenClient = client;
  let dead = false;
  const lost = (reason: string) => {
    if (dead || g.__orderListenClient !== client) return;
    dead = true;
    listenState.status = "idle";
    console.error("[events] se cortó LISTEN, reintentando:", reason);
    client.end().catch(() => {});
    // Avisar a todos: lo que pasó mientras no escuchábamos se recupera refrescando.
    dispatch();
    scheduleRetry();
  };
  client.on("notification", () => dispatch());
  client.on("error", (error) => lost(error.message));
  client.on("end", () => lost("conexión cerrada"));
  client
    .connect()
    .then(() => client.query("listen pedidos_cambios"))
    .then(() => {
      listenState.status = "on";
      retryDelay = RETRY_MIN_MS;
    })
    .catch((error: unknown) => {
      // Si ya lo manejó "lost" (evento error/end), no duplicar el reintento.
      if (dead || g.__orderListenClient !== client) return;
      listenState.status = "idle";
      dead = true;
      client.end().catch(() => {});
      console.error("[events] LISTEN falló, reintentando:", (error as Error).message);
      scheduleRetry();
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

// Corta la escucha (para scripts: sin esto el proceso no termina).
export async function stopListening(): Promise<void> {
  const client = g.__orderListenClient;
  g.__orderListenClient = undefined;
  listenState.status = "idle";
  listeners.clear();
  await client?.end().catch(() => {});
}
