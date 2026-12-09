"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";

// ---------------------------------------------------------------------------
// Conexión en vivo (SSE /api/events) COMPARTIDA por pestaña.
//
// El navegador permite solo ~6 conexiones HTTP/1.1 simultáneas por servidor.
// Un EventSource ocupa una para siempre, así que abrir uno por componente (y
// varias pantallas en el mismo navegador) agotaba el cupo y dejaba en cola las
// acciones y los refrescos durante minutos. Por eso:
//   - hay UN solo EventSource por pestaña, compartido por todos los oyentes;
//   - se cierra cuando la pestaña queda oculta y se reabre al volver a verse.
// ---------------------------------------------------------------------------

// Temas: "orders" (algún pedido cambió) y "stock" (lo que queda de cada
// producto; trae el dato en `payload`). Al reconectar, volver a la pestaña o
// recuperar el foco se avisa a todos sin payload, para que se pongan al día.
export type LiveTopic = "orders" | "stock";
export type StockPush = Array<[id: number, stock: number, available: 0 | 1]>;
type Entry = { topic: LiveTopic; fn: (payload?: StockPush) => void };

// Estado real de la conexión en vivo.
export type LiveStatus = "conectando" | "en_vivo" | "sin_conexion";

let status: LiveStatus = "conectando";
const statusListeners = new Set<() => void>();

function setStatus(next: LiveStatus) {
  if (status === next) return;
  status = next;
  for (const l of statusListeners) l();
}

function subscribeStatus(l: () => void): () => void {
  statusListeners.add(l);
  return () => {
    statusListeners.delete(l);
  };
}

export function useLiveStatus(): LiveStatus {
  return useSyncExternalStore(
    subscribeStatus,
    () => status,
    () => "conectando",
  );
}

// Devuelve un "programar" que ejecuta fn tras un retraso aleatorio (0 a maxMs)
// para repartir la carga cuando muchos teléfonos reciben el mismo evento. Si
// ya hay uno pendiente no agenda otro (coalesce); el timer se limpia al desmontar.
export function useJitteredCall(fn: () => void, maxMs = 1200): () => void {
  const fnRef = useRef(fn);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    fnRef.current = fn;
  });
  useEffect(
    () => () => {
      clearTimeout(timerRef.current);
      timerRef.current = undefined;
    },
    [],
  );
  return () => {
    if (timerRef.current !== undefined) return;
    timerRef.current = setTimeout(
      () => {
        timerRef.current = undefined;
        fnRef.current();
      },
      Math.floor(Math.random() * (maxMs + 1)),
    );
  };
}

const listeners = new Set<Entry>();
let source: EventSource | null = null;
let sourceHasStock = false;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let retryMs = 1000;
let docListenersOn = false;

function notify(topic: LiveTopic | null, payload?: StockPush) {
  if (document.visibilityState !== "visible") return;
  for (const entry of listeners) {
    if (topic && entry.topic !== topic) continue;
    try {
      entry.fn(payload);
    } catch {
      // un oyente roto no frena a los demás
    }
  }
}

function notifyAll() {
  notify(null);
}

function onMessage(e: MessageEvent) {
  const data = typeof e.data === "string" ? e.data : "";
  if (data === "changed") notify("orders");
  else if (data.startsWith("s:")) {
    let payload: StockPush | undefined;
    try {
      payload = JSON.parse(data.slice(2)) as StockPush;
    } catch {
      payload = undefined;
    }
    notify("stock", Array.isArray(payload) ? payload : undefined);
  } else notifyAll(); // "connected": ponerse al día
}

const wantsStock = () => [...listeners].some((l) => l.topic === "stock");

function open() {
  if (source || listeners.size === 0 || document.visibilityState !== "visible") return;
  clearTimeout(retryTimer);
  sourceHasStock = wantsStock();
  const es = new EventSource(sourceHasStock ? "/api/events?stock=1" : "/api/events");
  source = es;
  setStatus(navigator.onLine === false ? "sin_conexion" : "conectando");
  es.onopen = () => {
    retryMs = 1000;
    setStatus("en_vivo");
  };
  es.onmessage = onMessage;
  es.onerror = () => {
    if (source !== es) return;
    // EventSource reintenta solo mientras no esté CLOSED; si se cerró, reabrimos.
    if (es.readyState === EventSource.CLOSED) {
      source = null;
      setStatus("sin_conexion");
      retryTimer = setTimeout(open, retryMs);
      retryMs = Math.min(retryMs * 2, 15_000);
    } else {
      // el navegador está reintentando solo
      setStatus(navigator.onLine === false ? "sin_conexion" : "conectando");
    }
  };
}

// Al ocultarse la pestaña se cierra a propósito: no es un error, se mantiene el
// estado anterior.
function close() {
  clearTimeout(retryTimer);
  source?.close();
  source = null;
}

function onOffline() {
  setStatus("sin_conexion");
}

function onOnline() {
  // si había una conexión colgada, la descartamos y reabrimos ya
  source?.close();
  source = null;
  clearTimeout(retryTimer);
  retryMs = 1000;
  if (document.visibilityState === "visible" && listeners.size > 0) open();
  else setStatus("conectando");
}

function onVisibility() {
  if (document.visibilityState === "visible") {
    open();
    notifyAll(); // ponerse al día con lo que pasó mientras estaba oculta
  } else {
    close(); // libera la conexión para las demás pestañas
  }
}

function onFocus() {
  notifyAll();
}

function subscribe(entry: Entry): () => void {
  listeners.add(entry);
  // Si ya había conexión sin stock y ahora alguien lo quiere, se reabre.
  if (entry.topic === "stock" && source && !sourceHasStock) close();
  if (!docListenersOn) {
    docListenersOn = true;
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
  }
  if (navigator.onLine === false) setStatus("sin_conexion");
  open();
  return () => {
    listeners.delete(entry);
    if (listeners.size === 0) {
      close();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      setStatus("conectando");
      docListenersOn = false;
    }
  };
}

// Llama a onEvent cuando cambia algún pedido (solo con la pestaña visible),
// al volver a la pestaña y al recuperar el foco.
export function useLiveEvents(onEvent: () => void) {
  const callbackRef = useRef(onEvent);
  useEffect(() => {
    callbackRef.current = onEvent;
  });

  useEffect(() => subscribe({ topic: "orders", fn: () => callbackRef.current() }), []);
}

// Llama a onStock con lo que queda de cada producto cada vez que cambia. Sin
// payload (al conectar, volver a la pestaña o recuperar el foco) hay que
// pedirlo.
export function useLiveStock(onStock: (payload?: StockPush) => void) {
  const callbackRef = useRef(onStock);
  useEffect(() => {
    callbackRef.current = onStock;
  });

  useEffect(() => subscribe({ topic: "stock", fn: (p) => callbackRef.current(p) }), []);
}

// Refresca el server component actual en cada evento en vivo, más un
// polling de respaldo por si el stream se corta. jitterMs > 0 reparte los
// refrescos al azar en ese margen: para páginas que tienen abiertas muchas
// personas a la vez (la portada), así no le pegan todas juntas al servidor.
export function AutoRefresh({
  intervalMs = 8000,
  jitterMs = 0,
}: {
  intervalMs?: number;
  jitterMs?: number;
}) {
  const router = useRouter();
  const lastRef = useRef(0);

  const refresh = useRef(() => {});
  useEffect(() => {
    refresh.current = () => {
      const now = Date.now();
      if (now - lastRef.current < 400) return;
      lastRef.current = now;
      router.refresh();
    };
  }, [router]);

  const jittered = useJitteredCall(() => refresh.current(), jitterMs);
  useLiveEvents(() => (jitterMs > 0 ? jittered() : refresh.current()));

  // Con el canal en vivo el polling es solo un respaldo lento (60 s); sin él,
  // vuelve al intervalo normal.
  const live = useLiveStatus() === "en_vivo";
  useEffect(() => {
    const id = setInterval(
      () => {
        if (document.visibilityState === "visible") refresh.current();
      },
      live ? 60_000 : intervalMs,
    );
    return () => clearInterval(id);
  }, [live, intervalMs]);

  // al volver el canal en vivo, un refresh para ponerse al día
  const wasLive = useRef(live);
  useEffect(() => {
    if (live && !wasLive.current) refresh.current();
    wasLive.current = live;
  }, [live]);

  return null;
}
