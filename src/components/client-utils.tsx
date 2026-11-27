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

type Listener = () => void;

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

const listeners = new Set<Listener>();
let source: EventSource | null = null;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let retryMs = 1000;
let docListenersOn = false;

function notifyAll() {
  if (document.visibilityState !== "visible") return;
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // un oyente roto no frena a los demás
    }
  }
}

function open() {
  if (source || listeners.size === 0 || document.visibilityState !== "visible") return;
  clearTimeout(retryTimer);
  const es = new EventSource("/api/events");
  source = es;
  setStatus(navigator.onLine === false ? "sin_conexion" : "conectando");
  es.onopen = () => {
    retryMs = 1000;
    setStatus("en_vivo");
  };
  es.onmessage = notifyAll;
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

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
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
    listeners.delete(listener);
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

  useEffect(() => subscribe(() => callbackRef.current()), []);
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
