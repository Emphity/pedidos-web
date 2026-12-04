"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { ClientOrderView } from "@/lib/types";
import { trackOrdersAction } from "@/app/actions";
import { useJitteredCall, useLiveEvents } from "@/components/client-utils";
import {
  KEYS,
  ORDERS_INIT,
  readTokenCookie,
  sanitizeOrders,
  useHydrated,
  usePersistentState,
} from "@/components/cliente/storage";
import { EstadoStepper, statusMessage } from "@/components/cliente/talon";

const ACTIVOS = new Set(["pendiente_pago", "rechazado", "en_cola", "en_preparacion", "listo"]);

// Tarjeta "Tu pedido": si este celular ya hizo pedidos, los muestra arriba de todo
// con su estado en vivo. No escribe nada: solo lee lo que guarda /pedir.
export function TuPedido({ pedirHref }: { pedirHref: string }) {
  const hydrated = useHydrated();
  const [stored] = usePersistentState(KEYS.orders, ORDERS_INIT, sanitizeOrders);
  const [views, setViews] = useState<Record<string, ClientOrderView | null>>({});
  const [loaded, setLoaded] = useState(false);

  const tokenKey = hydrated
    ? [...new Set([...stored.map((o) => o.token), ...readTokenCookie()])].join(",")
    : "";
  const tokenRef = useRef(tokenKey);
  useEffect(() => {
    tokenRef.current = tokenKey;
  });

  const refresh = useCallback(async () => {
    const tokens = tokenRef.current ? tokenRef.current.split(",") : [];
    if (tokens.length === 0) return;
    try {
      const res = await trackOrdersAction(tokens);
      setViews((prev) => ({ ...prev, ...res }));
    } catch {
      /* sin conexión: queda lo último que vimos */
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (tokenKey) void refresh();
  }, [tokenKey, refresh]);

  const tokenCount = tokenKey ? tokenKey.split(",").length : 0;
  const onLive = useJitteredCall(() => void refresh(), 1200);
  useEffect(() => {
    if (tokenCount === 0) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 30_000);
    return () => clearInterval(id);
  }, [tokenCount, refresh]);

  if (!hydrated || tokenCount === 0) return null;

  const activos = Object.values(views)
    .filter((o): o is ClientOrderView => !!o && ACTIVOS.has(o.status))
    .sort((a, b) => (a.status === "listo" ? -1 : 0) - (b.status === "listo" ? -1 : 0));

  return (
    <>
      <LiveBridge onEvent={onLive} />
      {loaded && activos.length > 0 && (
        <section aria-labelledby="tu-pedido" className="mx-auto w-full max-w-md px-4 pt-6">
          <h2 id="tu-pedido" className="text-sm font-semibold uppercase tracking-wider text-muted">
            {activos.length > 1 ? "Tus pedidos" : "Tu pedido"}
          </h2>
          <div className="mt-3 flex flex-col gap-4" aria-live="polite">
            {activos.map((o) => (
              <TarjetaPedido key={o.token} order={o} href={pedirHref} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function LiveBridge({ onEvent }: { onEvent: () => void }) {
  useLiveEvents(onEvent);
  return null;
}

function TarjetaPedido({ order, href }: { order: ClientOrderView; href: string }) {
  if (order.status === "listo") {
    return (
      <article
        aria-label={`Pedido ${order.number} listo`}
        className="rounded-2xl border-2 border-gold bg-gold p-5 text-center text-navy shadow-lg"
      >
        <p className="text-lg font-bold">¡Tu pedido está listo!</p>
        <p className="font-display text-[5.5rem] uppercase leading-none">Nº {order.number}</p>
        <p className="mt-1 text-base font-semibold">
          Retiralo en el mostrador con el número {order.number}.
        </p>
        <Link
          href={href}
          className="mt-4 flex min-h-14 w-full items-center justify-center rounded-xl bg-navy px-4 text-lg font-bold text-white focus-visible:outline-navy"
        >
          Ver mi pedido
        </Link>
      </article>
    );
  }

  const problema = order.status === "rechazado";
  return (
    <article
      aria-label={`Pedido ${order.number}`}
      className={`rounded-2xl border bg-card p-5 ${problema ? "border-flag" : "border-line"}`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-display text-5xl uppercase leading-none text-gold">Nº {order.number}</p>
        <p className="text-right text-base font-bold">{etiqueta(order)}</p>
      </div>
      <p className="mt-2 text-base leading-snug text-foreground/90">{statusMessage(order)}</p>
      <div className="mt-4">
        <EstadoStepper status={order.status} />
      </div>
      <Link
        href={href}
        className="mt-5 flex min-h-14 w-full items-center justify-center rounded-xl border border-gold px-4 text-lg font-bold text-gold"
      >
        Ver mi pedido
      </Link>
    </article>
  );
}

function etiqueta(o: ClientOrderView): string {
  switch (o.status) {
    case "pendiente_pago":
      return "Falta pagar";
    case "rechazado":
      return "Revisá el pago";
    case "en_cola":
      return "En cola";
    case "en_preparacion":
      return "En preparación";
    default:
      return "";
  }
}
