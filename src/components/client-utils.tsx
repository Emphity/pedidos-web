"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

export function readLocal<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
    return fallback;
  } catch {
    return fallback;
  }
}

// Suscribe a los eventos en vivo (SSE /api/events) y al foco/visibilidad de la
// pestaña. Reconecta solo si el stream se cierra. El callback se dispara solo
// con la pestaña visible.
export function useLiveEvents(onEvent: () => void) {
  const callbackRef = useRef(onEvent);
  useEffect(() => {
    callbackRef.current = onEvent;
  });

  useEffect(() => {
    let source: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let retryMs = 1000;
    let disposed = false;

    const fire = () => {
      if (document.visibilityState === "visible") callbackRef.current();
    };

    const connect = () => {
      if (disposed) return;
      source = new EventSource("/api/events");
      source.onopen = () => {
        retryMs = 1000;
      };
      source.onmessage = fire;
      source.onerror = () => {
        // EventSource reintenta solo mientras no esté CLOSED; si se cerró, reabrimos.
        if (source && source.readyState === EventSource.CLOSED) {
          source.close();
          source = null;
          retryTimer = setTimeout(connect, retryMs);
          retryMs = Math.min(retryMs * 2, 15_000);
        }
      };
    };

    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      if (!source) {
        clearTimeout(retryTimer);
        connect();
      }
      fire();
    };

    connect();
    window.addEventListener("focus", fire);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      disposed = true;
      clearTimeout(retryTimer);
      source?.close();
      window.removeEventListener("focus", fire);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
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
