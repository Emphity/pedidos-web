"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  cancelOrderAction,
  confirmPaymentAction,
  type ActionResult,
} from "@/app/actions";
import { formatMoney } from "@/lib/format";
import type { PanelOrder } from "@/lib/types";

const METHODS = [
  { id: "efectivo", label: "Efectivo", empty: "No hay pagos pendientes en efectivo." },
  {
    id: "transferencia",
    label: "Transferencia",
    empty: "No hay pagos pendientes por transferencia.",
  },
] as const;

type MethodId = (typeof METHODS)[number]["id"];

export function PaymentsPanel({ unpaid }: { unpaid: PanelOrder[] }) {
  const [error, setError] = useState<string | null>(null);
  const [pendingAction, startTransition] = useTransition();
  const [method, setMethod] = useState<MethodId>("efectivo");

  function runAction(action: () => Promise<ActionResult>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) setError(result.error);
    });
  }

  if (unpaid.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line bg-card p-8 text-center">
        <p className="text-sm text-muted">No hay pedidos esperando el pago.</p>
        <Link
          href="/mozo"
          className="mt-2 inline-block text-sm font-semibold text-brand underline-offset-4 hover:underline"
        >
          Ir al panel
        </Link>
      </div>
    );
  }

  const orders = unpaid.filter((order) => order.payment === method);
  const activeMethod = METHODS.find((m) => m.id === method) ?? METHODS[0];

  return (
    <section>
      {error && (
        <p
          role="alert"
          className="mb-3 rounded-lg border border-flag/30 bg-flag/10 px-3 py-2 text-sm font-medium text-flag"
        >
          {error}
        </p>
      )}

      <div className="mb-3 flex flex-wrap gap-1 rounded-xl border border-line bg-card p-1">
        {METHODS.map((m) => {
          const count = unpaid.filter((order) => order.payment === m.id).length;
          const active = m.id === method;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setMethod(m.id)}
              aria-current={active ? "true" : undefined}
              className={
                active
                  ? "flex-1 rounded-lg bg-navy px-3 py-1.5 text-center text-sm font-bold text-gold"
                  : "flex-1 rounded-lg px-3 py-1.5 text-center text-sm font-semibold text-muted transition-colors hover:text-foreground"
              }
            >
              {m.label} ({count})
            </button>
          );
        })}
      </div>

      {orders.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-card p-8 text-center">
          <p className="text-sm text-muted">{activeMethod.empty}</p>
        </div>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] gap-3">
          {orders.map((order) => (
            <li key={order.id}>
              <UnpaidCard
                order={order}
                disabled={pendingAction}
                onConfirmPayment={() =>
                  runAction(() => confirmPaymentAction(order.id))
                }
                onCancel={() => runAction(() => cancelOrderAction(order.id))}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function UnpaidCard({
  order,
  disabled,
  onConfirmPayment,
  onCancel,
}: {
  order: PanelOrder;
  disabled: boolean;
  onConfirmPayment: () => void;
  onCancel: () => void;
}) {
  function confirmPayment() {
    if (
      window.confirm(
        `Pedido ${order.code}\n\n¿Confirmar pago de ${formatMoney(order.totalOrdered)} (${order.payment})?`,
      )
    ) {
      onConfirmPayment();
    }
  }

  function confirmCancel() {
    if (
      window.confirm(
        `Pedido ${order.code}\n\nSe reintegra al stock lo que no se entregó.\n¿Cancelar el pedido?`,
      )
    ) {
      onCancel();
    }
  }

  return (
    <article className="max-w-[350px] rounded-xl border border-line bg-card p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <span className="rounded-lg bg-navy px-2 py-1 font-mono text-lg font-bold tracking-widest text-gold">
          {order.code}
        </span>
        <h3 className="text-lg font-bold text-ink">
          Total: {formatMoney(order.totalOrdered)}
        </h3>
      </header>
      <footer className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
        <button
          type="button"
          disabled={disabled}
          onClick={confirmPayment}
          className="rounded-lg bg-gold px-4 py-2 text-sm font-bold text-navy disabled:opacity-40"
        >
          Confirmar pago
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={confirmCancel}
          className="ml-auto rounded-lg border border-flag/40 px-4 py-2 text-sm font-semibold text-flag disabled:opacity-40"
        >
          Cancelar
        </button>
      </footer>
    </article>
  );
}
