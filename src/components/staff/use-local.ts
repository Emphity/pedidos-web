"use client";

import { useSyncExternalStore } from "react";

const EVENT = "staff-local-change";

function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(EVENT, cb);
  };
}

// Lee un valor de localStorage (null en el servidor o si falla).
export function useLocalValue(key: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    () => null,
  );
}

export function setLocalValue(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* sin almacenamiento: seguimos igual */
  }
  window.dispatchEvent(new Event(EVENT));
}
