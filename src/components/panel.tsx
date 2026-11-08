"use client";

import { useMemo, useState, useTransition } from "react";
import {
  cancelOrderAction,
  deliverUnitAction,
  deliverWholeOrderAction,
  type ActionResult,
} from "@/app/actions";
import { formatMoney, lineLabel } from "@/lib/format";
import type { PanelOrder, CatalogItem } from "@/lib/types";
import { OrderForm } from "@/components/order-form";

type Tab = "pendientes" | "entregados" | "cancelados";

export function Panel({
  pending,
  delivered,
  cancelled,
  catalog,
}: {
  pending: PanelOrder[];
  delivered: PanelOrder[];
  cancelled: PanelOrder[];
  catalog: CatalogItem[];
}) {
  const [tab, setTab] = useState<Tab>("pendientes");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pendingAction, startTransition] = useTransition();

  const lists = { pendientes: pending, entregados: delivered, cancelados: cancelled };
  const count = {
    pendientes: pending.length,
    entregados: delivered.length,
    cancelados: cancelled.length,
  };

  const orders = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return lists[tab];
    return lists[tab].filter((o) =>
      [o.code, o.customer, o.tableNumber, o.tableSection]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, tab, pending, delivered, cancelled]);

  function runAction(action: () => Promise<ActionResult>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) setError(result.error);
    });
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6">
      <div className="mb-3 flex items-center justify-between gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar código, nombre o mesa"
          className="w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-brand"
        />
      </div>

      <div className="mb-4 grid grid-cols-3 gap-2 text-xs font-semibold">
        {(Object.keys(lists) as Tab[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-lg px-3 py-2 capitalize ${
              tab === key
                ? "bg-brand text-white"
                : "bg-soft text-muted ring-1 ring-line"
            }`}
          >
            {key} ({count[key]})
          </button>
        ))}
      </div>

      {error && (
        <p
          role="alert"
          className="mb-3 rounded-lg border border-flag/30 bg-flag/10 px-3 py-2 text-sm font-medium text-flag"
        >
          {error}
        </p>
      )}

      {orders.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line bg-card p-6 text-center text-sm text-muted">
          {tab === "pendientes"
            ? "Sin pedidos pendientes. Los nuevos aparecen solos."
            : "Nada por acá todavía."}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {orders.map((order) => (
            <li key={order.id}>
              <OrderCard
                order={order}
                disabled={pendingAction}
                onDeliverUnit={(itemId) =>
                  runAction(() => deliverUnitAction(itemId))
                }
                onDeliverWhole={() => runAction(() => deliverWholeOrderAction(order.id))}
                onCancel={() => runAction(() => cancelOrderAction(order.id))}
              />
            </li>
          ))}
        </ul>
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

function OrderCard({
  order,
  disabled,
  onDeliverUnit,
  onDeliverWhole,
  onCancel,
}: {
  order: PanelOrder;
  disabled: boolean;
  onDeliverUnit: (itemId: number) => void;
  onDeliverWhole: () => void;
  onCancel: () => void;
}) {
  const remaining = order.totalOrdered - order.totalDelivered;
  const isPending = !order.cancelled && !order.fullyDelivered && remaining > 0;

  function confirmDeliverWhole() {
    if (
      window.confirm(
        `Pedido ${order.code} · ${order.customer}\n\nVerificá con el cliente que es suyo (código y nombre).\n¿Entregás todo y cobrás ${formatMoney(remaining)} (${order.payment})?`,
      )
    ) {
      onDeliverWhole();
    }
  }

  function confirmCancel() {
    if (
      window.confirm(
        `Pedido ${order.code} · ${order.customer}\n\nSe reintegra al stock lo que no se entregaró.\n¿Cancelar el pedido?`,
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
          {order.cancelled && (
            <span className="ml-2 rounded bg-flag px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
              Cancelado
            </span>
          )}
          <h3 className="mt-1 text-sm font-semibold text-ink">
            {order.customer} · Mesa {order.tableNumber} ({order.tableSection})
          </h3>
          <p className="text-xs text-muted">
            Pago: {order.payment}
          </p>
        </div>
        <div className="text-right text-sm">
          <p className="font-semibold text-ink">
            Cobrado {formatMoney(order.totalDelivered)} de{" "}
            {formatMoney(order.totalOrdered)}
          </p>
        </div>
      </header>

      <ul className="mt-3 flex flex-col divide-y divide-line">
        {order.items.map((item) => {
          const left = item.qty - item.deliveredQty;
          return (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2"
            >
              <div className="text-sm">
                <p className="font-medium text-ink">
                  {lineLabel(
                    item.productName,
                    item.qty,
                    item.options ?? {},
                  )}
                </p>
                <p className="text-xs text-muted">
                  {item.deliveredQty}/{item.qty} entregadas ·{" "}
                  {formatMoney(item.deliveredQty * item.unitPrice)} cobradas
                </p>
              </div>
              {left > 0 && !order.cancelled && !order.fullyDelivered && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onDeliverUnit(item.id)}
                  className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                >
                  Entregar uno ({left} esperando)
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {isPending && (
        <footer className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
          <button
            type="button"
            disabled={disabled}
            onClick={confirmDeliverWhole}
            className="rounded-lg bg-gold px-4 py-2 text-sm font-bold text-navy disabled:opacity-40"
          >
            Pedido entregado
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
      )}
    </article>
  );
}


