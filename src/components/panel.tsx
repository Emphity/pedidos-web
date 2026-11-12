"use client";

import { useState, useTransition } from "react";
import {
  cancelOrderAction,
  confirmPaymentAction,
  type ActionResult,
} from "@/app/actions";
import { formatMoney } from "@/lib/format";
import type { PanelOrder, PanelLine, CatalogItem } from "@/lib/types";
import { OrderForm } from "@/components/order-form";
import { KanbanBoard } from "@/components/kanban-board";

export function Panel({
  unpaid,
  lines,
  delivered,
  cancelled,
  catalog,
}: {
  unpaid: PanelOrder[];
  lines: {
    waiting: PanelLine[];
    preparing: PanelLine[];
    ready: PanelLine[];
  };
  delivered: PanelOrder[];
  cancelled: PanelOrder[];
  catalog: CatalogItem[];
}) {
  const [error, setError] = useState<string | null>(null);
  const [pendingAction, startTransition] = useTransition();

  function runAction(action: () => Promise<ActionResult>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) setError(result.error);
    });
  }

  const totalKanban =
    lines.waiting.length + lines.preparing.length + lines.ready.length;
  const totalFinal = delivered.length + cancelled.length;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6">
      {unpaid.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-ink">
            Por cobrar ({unpaid.length})
          </h2>
          <ul className="flex flex-col gap-3">
            {unpaid.map((order) => (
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
        </section>
      )}

      {error && (
        <p
          role="alert"
          className="mb-3 rounded-lg border border-flag/30 bg-flag/10 px-3 py-2 text-sm font-medium text-flag"
        >
          {error}
        </p>
      )}

      {totalKanban > 0 ? (
        <KanbanBoard
          waiting={lines.waiting}
          preparing={lines.preparing}
          ready={lines.ready}
        />
      ) : (
        <div className="rounded-xl border border-dashed border-line bg-card p-8 text-center">
          <p className="text-sm text-muted">
            {unpaid.length > 0
              ? "Confirmá los pagos para empezar a preparar."
              : "No hay pedidos en proceso."}
          </p>
        </div>
      )}

      {totalFinal > 0 && (
        <section className="mt-6">
          <details className="rounded-xl border border-line bg-card">
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-ink">
              Historial ({delivered.length} entregados, {cancelled.length} cancelados)
            </summary>
            <div className="border-t border-line p-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {delivered.length > 0 && (
                  <div>
                    <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">
                      Entregados
                    </h3>
                    <ul className="flex flex-col gap-2">
                      {delivered.map((order) => (
                        <li
                          key={order.id}
                          className="rounded-lg bg-soft px-3 py-2 text-sm"
                        >
                          <span className="font-mono font-bold text-navy">
                            {order.code}
                          </span>
                          <span className="ml-2 text-xs text-muted">
                            {formatMoney(order.totalDelivered)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {cancelled.length > 0 && (
                  <div>
                    <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">
                      Cancelados
                    </h3>
                    <ul className="flex flex-col gap-2">
                      {cancelled.map((order) => (
                        <li
                          key={order.id}
                          className="rounded-lg bg-soft px-3 py-2 text-sm"
                        >
                          <span className="font-mono font-bold text-navy">
                            {order.code}
                          </span>
                          <span className="ml-2 text-xs text-muted">
                            {formatMoney(order.totalOrdered)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </details>
        </section>
      )}

      <details className="mt-6 rounded-xl border border-line bg-card p-4">
        <summary className="cursor-pointer text-sm font-semibold text-ink">
          Cargar pedido de un cliente sin celular
        </summary>
        <div className="mt-3">
          <OrderForm catalog={catalog} />
        </div>
      </details>
    </div>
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
    <article className="rounded-xl border border-line bg-card p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <span className="rounded-lg bg-navy px-2 py-1 font-mono text-lg font-bold tracking-widest text-gold">
            {order.code}
          </span>
          <span className="ml-2 rounded bg-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted">
            {order.payment}
          </span>
          <h3 className="mt-1 text-sm font-semibold text-ink">Por cobrar</h3>
          <p className="text-xs text-muted">
            Total: {formatMoney(order.totalOrdered)}
          </p>
        </div>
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
          className="rounded-lg border border-flag/40 px-4 py-2 text-sm font-semibold text-flag disabled:opacity-40"
        >
          Cancelar
        </button>
      </footer>
    </article>
  );
}
