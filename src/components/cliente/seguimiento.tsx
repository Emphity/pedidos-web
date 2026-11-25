"use client";

import { useState, useTransition } from "react";
import type { ClientOrderView } from "@/lib/types";
import { cancelMyOrderAction, resubmitTransferAction } from "@/app/actions";
import type { OrderRef } from "./storage";
import { EstadoStepper, statusMessage, Talon } from "./talon";
import { enableNotifications, useNotifPermission } from "./avisos";

type Props = {
  orders: OrderRef[];
  live: Record<string, ClientOrderView | null | undefined>;
  now: number;
  onRefresh: () => void;
  onNewOrder: () => void;
};

function PedidoCard({
  order,
  now,
  onRefresh,
}: {
  order: ClientOrderView;
  now: number;
  onRefresh: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [holder, setHolder] = useState("");
  const [error, setError] = useState<string | null>(null);

  const canCancel = order.status === "pendiente_pago" || order.status === "rechazado";

  function run(fn: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setError(null);
    startTransition(async () => {
      try {
        const res = await fn();
        if (!res.ok) setError(res.error);
        else {
          setConfirmCancel(false);
          setHolder("");
          onRefresh();
        }
      } catch {
        setError("No pudimos completar la acción. Revisá tu conexión y probá de nuevo.");
      }
    });
  }

  return (
    <section aria-label={`Pedido ${order.number}`} className="flex flex-col gap-4">
      <Talon order={order} now={now} />

      <p role="status" className="text-center text-base leading-snug">
        {statusMessage(order)}
      </p>

      <EstadoStepper status={order.status} />

      {order.status === "rechazado" && (
        <form
          className="rounded-2xl border border-line bg-card p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (holder.trim()) run(() => resubmitTransferAction(order.token, holder.trim()));
          }}
        >
          <label htmlFor={`titular-${order.token}`} className="text-sm font-semibold">
            Nombre del titular que transfirió
          </label>
          <input
            id={`titular-${order.token}`}
            type="text"
            autoComplete="name"
            maxLength={80}
            value={holder}
            onChange={(e) => setHolder(e.target.value)}
            className="mt-1.5 min-h-12 w-full rounded-xl border border-line bg-background px-3 text-base"
            placeholder="Como figura en tu banco"
          />
          <button
            type="submit"
            disabled={pending || !holder.trim()}
            className="mt-3 min-h-12 w-full rounded-xl bg-gold px-4 font-bold text-background disabled:opacity-50"
          >
            {pending ? "Enviando…" : "Ya transferí, volver a enviar"}
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="text-sm font-semibold text-[#ff7a8a]">
          {error}
        </p>
      )}

      {canCancel &&
        (confirmCancel ? (
          <div className="rounded-2xl border border-flag bg-flag/10 p-4">
            <p className="text-sm font-semibold">
              ¿Cancelar el pedido Nº {order.number}? No se puede deshacer.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => cancelMyOrderAction(order.token))}
                className="min-h-12 rounded-xl bg-flag px-3 font-bold text-white disabled:opacity-50"
              >
                {pending ? "Cancelando…" : "Sí, cancelar"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmCancel(false)}
                className="min-h-12 rounded-xl border border-line px-3 font-semibold"
              >
                No, mantenerlo
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmCancel(true)}
            className="min-h-12 rounded-xl border border-line px-4 font-semibold text-[#ff7a8a]"
          >
            Cancelar pedido
          </button>
        ))}
    </section>
  );
}

function OfertaAviso() {
  const perm = useNotifPermission();
  const [busy, setBusy] = useState(false);

  if (perm === "granted") {
    return (
      <p className="rounded-2xl border border-line bg-card p-4 text-sm">
        Aviso activado: te avisamos cuando tu pedido esté listo.
      </p>
    );
  }
  if (perm === "denied") {
    return (
      <p className="rounded-2xl border border-line bg-card p-4 text-sm text-muted">
        Las notificaciones están bloqueadas en este navegador. Mantené esta pantalla abierta:
        vas a ver un aviso y el celular va a vibrar cuando esté listo.
      </p>
    );
  }
  return (
    <div className="rounded-2xl border border-line bg-card p-4">
      <p className="text-sm">
        {perm === "unsupported"
          ? "Mantené esta pantalla abierta: te avisamos con una alerta y vibración cuando esté listo."
          : "Activá el aviso y te avisamos con una notificación cuando esté listo."}
      </p>
      {perm === "default" && (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await enableNotifications();
            setBusy(false);
          }}
          className="mt-3 min-h-12 w-full rounded-xl bg-gold px-4 font-bold text-background disabled:opacity-50"
        >
          Avisarme cuando esté listo
        </button>
      )}
    </div>
  );
}

export function Seguimiento({ orders, live, now, onRefresh, onNewOrder }: Props) {
  const sorted = [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const hasActive = sorted.some(
    (o) => o.lastStatus !== "entregado" && o.lastStatus !== "cancelado",
  );

  return (
    <div>
      <h2 className="font-display text-3xl uppercase leading-none">Tus pedidos</h2>

      {sorted.length === 0 && (
        <div className="mt-6 rounded-2xl border border-line bg-card p-6 text-center">
          <p className="font-semibold">No tenés pedidos en curso.</p>
          <p className="mt-1 text-sm text-muted">Armá uno desde la carta.</p>
        </div>
      )}

      <div className="mt-4 flex flex-col gap-8">
        {hasActive && <OfertaAviso />}
        {sorted.map((ref) => {
          const view = live[ref.token];
          if (!view) {
            return (
              <div
                key={ref.token}
                className="talon px-6 py-5 font-display text-4xl"
                role="status"
              >
                Nº {ref.number || "…"}
                <span className="block font-sans text-sm font-normal">Cargando pedido…</span>
              </div>
            );
          }
          return <PedidoCard key={ref.token} order={view} now={now} onRefresh={onRefresh} />;
        })}
      </div>

      <button
        type="button"
        onClick={onNewOrder}
        className="mt-8 min-h-14 w-full rounded-xl bg-gold px-4 text-lg font-bold text-background"
      >
        Hacer otro pedido
      </button>
    </div>
  );
}
