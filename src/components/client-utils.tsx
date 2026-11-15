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

// Suscribe a los eventos en vivo (SSE) y al foco de la pestaña: dispara
// el callback solo cuando la pestaña está visible.
export function useLiveEvents(onEvent: () => void) {
  const callbackRef = useRef(onEvent);
  useEffect(() => {
    callbackRef.current = onEvent;
  });

  useEffect(() => {
    const fire = () => {
      if (document.visibilityState === "visible") callbackRef.current();
    };
    const source = new EventSource("/api/events");
    source.onmessage = fire;
    window.addEventListener("focus", fire);
    document.addEventListener("visibilitychange", fire);
    return () => {
      source.close();
      window.removeEventListener("focus", fire);
      document.removeEventListener("visibilitychange", fire);
    };
  }, []);
}

// Refresca el server component actual con los eventos en vivo.
export function AutoRefresh() {
  const router = useRouter();
  useLiveEvents(router.refresh);
  return null;
}
