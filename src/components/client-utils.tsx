"use client";

import { useEffect, useRef } from "react";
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
  es.onopen = () => {
    retryMs = 1000;
  };
  es.onmessage = notifyAll;
  es.onerror = () => {
    // EventSource reintenta solo mientras no esté CLOSED; si se cerró, reabrimos.
    if (es.readyState === EventSource.CLOSED && source === es) {
      source = null;
      retryTimer = setTimeout(open, retryMs);
      retryMs = Math.min(retryMs * 2, 15_000);
    }
  };
}

function close() {
  clearTimeout(retryTimer);
  source?.close();
  source = null;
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
  }
  open();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      close();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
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
// polling de respaldo por si el stream se corta.
export function AutoRefresh({ intervalMs = 8000 }: { intervalMs?: number }) {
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

  useLiveEvents(() => refresh.current());

  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") refresh.current();
    }, intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);

  return null;
}
