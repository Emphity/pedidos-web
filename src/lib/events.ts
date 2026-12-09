import pg from "pg";
import { listenUrl, pgConfig } from "@/lib/db";

// Pub/sub en proceso + LISTEN de Postgres. Los triggers de la base hacen
// pg_notify('pedidos_cambios') en cada cambio de pedido y
// pg_notify('pedidos_stock') en cada cambio de stock, así que también se
// enteran las demás instancias del servidor. Si LISTEN no está disponible
// (p. ej. pooler en modo transacción) seguimos solo con el pub/sub local.
//
// Hay dos temas: "orders" (pedidos) y "stock" (lo que queda de cada producto).

export type Topic = "orders" | "stock";
type Listener = () => void;

const CHANNEL: Record<string, Topic> = {
  pedidos_cambios: "orders",
  pedidos_stock: "stock",
};

// El stock cambia con cada "+" de cada celular: se avisa como mucho cada
// 250 ms (se juntan en un solo aviso) para no inundar a los celulares.
const FIRE_DELAY_MS: Record<Topic, number> = { orders: 40, stock: 250 };

const g = globalThis as unknown as {
  __orderEventListeners?: Set<Listener>;
  __stockEventListeners?: Set<Listener>;
  __orderListenState?: { status: "idle" | "starting" | "on"; lastTry: number };
  __eventFireTimers?: Partial<Record<Topic, ReturnType<typeof setTimeout>>>;
  __orderListenClient?: pg.Client;
};

const topicListeners: Record<Topic, Set<Listener>> = {
  orders: (g.__orderEventListeners ??= new Set<Listener>()),
  stock: (g.__stockEventListeners ??= new Set<Listener>()),
};
const fireTimers = (g.__eventFireTimers ??= {});
const anyListener = () => topicListeners.orders.size + topicListeners.stock.size > 0;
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
    if (anyListener()) startListening();
  }, delay);
}

function dispatch(topic: Topic): void {
  // Junta ráfagas (publish local + NOTIFY de la base) en un solo aviso.
  if (fireTimers[topic]) return;
  fireTimers[topic] = setTimeout(() => {
    fireTimers[topic] = undefined;
    for (const listener of topicListeners[topic]) {
      try {
        listener();
      } catch {
        // un oyente roto no frena a los demás
      }
    }
  }, FIRE_DELAY_MS[topic]);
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
    dispatch("orders");
    dispatch("stock");
    scheduleRetry();
  };
  client.on("notification", (msg) => dispatch(CHANNEL[msg.channel] ?? "orders"));
  client.on("error", (error) => lost(error.message));
  client.on("end", () => lost("conexión cerrada"));
  client
    .connect()
    .then(() => client.query("listen pedidos_cambios; listen pedidos_stock"))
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

export function subscribe(listener: Listener, topic: Topic = "orders"): () => void {
  topicListeners[topic].add(listener);
  startListening();
  return () => {
    topicListeners[topic].delete(listener);
  };
}

// Dispara el aviso local tras una mutación de pedidos.
export function publish(): void {
  dispatch("orders");
}

// Dispara el aviso local tras un cambio de stock (reservas, pedidos, admin).
export function publishStock(): void {
  dispatch("stock");
}

// Corta la escucha (para scripts: sin esto el proceso no termina).
export async function stopListening(): Promise<void> {
  const client = g.__orderListenClient;
  g.__orderListenClient = undefined;
  listenState.status = "idle";
  topicListeners.orders.clear();
  topicListeners.stock.clear();
  await client?.end().catch(() => {});
}
