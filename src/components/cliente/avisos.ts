"use client";

import { useSyncExternalStore } from "react";

// ---------- permiso de notificaciones ----------
export type NotifState = "unsupported" | "default" | "granted" | "denied";

const permListeners = new Set<() => void>();

function permSnapshot(): NotifState {
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.permission;
}

export function useNotifPermission(): NotifState {
  return useSyncExternalStore(
    (cb) => {
      permListeners.add(cb);
      return () => permListeners.delete(cb);
    },
    permSnapshot,
    () => "unsupported",
  );
}

let audioCtx: AudioContext | null = null;

// Hay que llamarla desde un gesto del usuario para que el beep suene después.
export async function enableNotifications(): Promise<NotifState> {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (Ctx && !audioCtx) audioCtx = new Ctx();
    void audioCtx?.resume();
  } catch {
    /* sin audio */
  }
  if ("serviceWorker" in navigator) {
    try {
      await navigator.serviceWorker.register("/sw.js");
    } catch {
      /* sin service worker */
    }
  }
  if (typeof Notification !== "undefined" && Notification.permission === "default") {
    try {
      await Notification.requestPermission();
    } catch {
      /* el navegador no deja pedir permiso */
    }
  }
  permListeners.forEach((l) => l());
  return permSnapshot();
}

export function registerWorkerIfGranted() {
  if (permSnapshot() === "granted" && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
}

function beep() {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    const ctx = audioCtx;
    void ctx.resume();
    const t0 = ctx.currentTime;
    [880, 1175].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t0 + i * 0.22);
      gain.gain.exponentialRampToValueAtTime(0.25, t0 + i * 0.22 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.22 + 0.2);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0 + i * 0.22);
      osc.stop(t0 + i * 0.22 + 0.22);
    });
  } catch {
    /* sin audio */
  }
}

const VIBRATION = [250, 120, 250, 120, 400];

// Avisa que el pedido está listo: vibración, sonido y notificación del sistema.
export async function alertOrderReady(number: number) {
  try {
    navigator.vibrate?.(VIBRATION);
  } catch {
    /* sin vibración */
  }
  beep();
  if (permSnapshot() !== "granted") return;
  const title = `Tu pedido Nº ${number} está listo`;
  const options: NotificationOptions & { vibrate?: number[] } = {
    body: "Retiralo en el mostrador",
    tag: `pedido-${number}`,
    icon: "/logo-512.png",
    vibrate: VIBRATION,
  };
  try {
    if ("serviceWorker" in navigator) {
      const reg =
        (await navigator.serviceWorker.getRegistration()) ??
        (await navigator.serviceWorker.register("/sw.js"));
      await reg.showNotification(title, options);
      return;
    }
    new Notification(title, options);
  } catch {
    /* sin notificaciones */
  }
}
