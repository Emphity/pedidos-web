"use client";

import { useMemo, useState, useTransition } from "react";
import {
  cancelOrderAction,
  confirmPaymentAction,
  deliverUnitAction,
  deliverWholeOrderAction,
  markItemReadyAction,
  type ActionResult,
} from "@/app/actions";
import { formatMoney, lineLabel } from "@/lib/format";
import type { PanelOrder, PanelItem, CatalogItem } from "@/lib/types";
import { OrderForm } from "@/components/order-form";

type Tab = "unpaid" | "preparing" | "ready" | "delivered" | "cancelled";

const TAB_LABELS: Record<Tab, string> = {
  unpaid: "Por cobrar",
  preparing: "Preparando",
  ready: "Para retirar",
  delivered: "Entregados",
  cancelled: "Cancelados",
};

export function Panel({
  unpaid,
  preparing,
  ready,
  delivered,
  cancelled,
  catalog,
}: {
  unpaid: PanelOrder[];
  preparing: PanelOrder[];
  ready: PanelOrder[];
  delivered: PanelOrder[];
  cancelled: PanelOrder[];
  catalog: CatalogItem[];
}) {
  const [tab, setTab] = useState<Tab>("unpaid");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pendingAction, startTransition] = useTransition();

  const lists: Record<Tab, PanelOrder[]> = {
    unpaid,
    preparing,
    ready,
    delivered,
    cancelled,
  };
  const count = {
    unpaid: unpaid.length,
    preparing: preparing.length,
    ready: ready.length,
    delivered: delivered.length,
    cancelled: cancelled.length,
  };

  const orders = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return lists[tab];
    return lists[tab].filter((o) => o.code.toLowerCase().includes(q));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, tab, unpaid, preparing, ready, delivered, cancelled]);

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
          placeholder="Buscar código"
          className="w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-brand"
        />
      </div>

      <div className="mb-4 grid grid-cols-5 gap-1.5 text-[11px] font-semibold">
        {(Object.keys(lists) as Tab[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-lg px-2 py-2 capitalize ${
              tab === key
                ? "bg-brand text-white"
                : "bg-soft text-muted ring-1 ring-line"
            }`}
          >
            {TAB_LABELS[key]} ({count[key]})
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
          {tab === "unpaid"
            ? "Sin pedidos esperando pago."
            : tab === "preparing"
              ? "Nada en preparación."
              : tab === "ready"
                ? "Ningún pedido listo para retirar."
                : "Nada por acá todavía."}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {orders.map((order) => (
            <li key={order.id}>
              <OrderCard
                order={order}
                tab={tab}
                disabled={pendingAction}
                onConfirmPayment={() =>
                  runAction(() => confirmPaymentAction(order.id))
                }
                onMarkReady={(itemId) => runAction(() => markItemReadyAction(itemId))}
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
  tab,
  disabled,
  onConfirmPayment,
  onMarkReady,
  onDeliverUnit,
  onDeliverWhole,
  onCancel,
}: {
  order: PanelOrder;
  tab: Tab;
  disabled: boolean;
  onConfirmPayment: () => void;
  onMarkReady: (itemId: number) => void;
  onDeliverUnit: (itemId: number) => void;
  onDeliverWhole: () => void;
  onCancel: () => void;
}) {
  const remaining = order.totalOrdered - order.totalDelivered;
  const isPending = !order.cancelled && !order.fullyDelivered && remaining > 0;

  const pendingFirstItems = [...order.items].sort(
    (a, b) => Number(b.qty - b.deliveredQty > 0) - Number(a.qty - a.deliveredQty > 0),
  );

  function confirmPayment() {
    if (
      window.confirm(
        `Pedido ${order.code}\n\n¿Confirmar pago de ${formatMoney(order.totalOrdered)} (${order.payment})?`,
      )
    ) {
      onConfirmPayment();
    }
  }

  function confirmDeliverWhole() {
    if (
      window.confirm(
        `Pedido ${order.code}\n\n¿Entregás todo lo que queda (${formatMoney(remaining)})?`,
      )
    ) {
      onDeliverWhole();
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
          <h3 className="mt-1 text-sm font-semibold text-ink">
            {tab === "unpaid"
              ? "Esperando pago"
              : tab === "preparing"
                ? "En preparación"
                : tab === "ready"
                  ? "Listo para retirar"
                  : tab === "delivered"
                    ? "Entregado"
                    : "Cancelado"}
          </h3>
          <p className="text-xs text-muted">
            Total: {formatMoney(order.totalOrdered)}
          </p>
        </div>
        <div className="text-right text-sm">
          <p className="font-semibold text-ink">
            Entregado {formatMoney(order.totalDelivered)} de{" "}
            {formatMoney(order.totalOrdered)}
          </p>
        </div>
      </header>

      <ul className="mt-3 flex flex-col divide-y divide-line">
        {pendingFirstItems.map((item) => (
          <ItemRow
            key={item.id}
            item={item}
            order={order}
            tab={tab}
            disabled={disabled}
            onMarkReady={onMarkReady}
            onDeliverUnit={onDeliverUnit}
          />
        ))}
      </ul>

      {tab === "unpaid" && (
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
      )}

      {tab === "preparing" && (
        <footer className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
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

      {tab === "ready" && isPending && (
        <footer className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
          <button
            type="button"
            disabled={disabled}
            onClick={confirmDeliverWhole}
            className="rounded-lg bg-gold px-4 py-2 text-sm font-bold text-navy disabled:opacity-40"
          >
            Pedido entregado
          </button>
        </footer>
      )}
    </article>
  );
}

function ItemRow({
  item,
  order,
  tab,
  disabled,
  onMarkReady,
  onDeliverUnit,
}: {
  item: PanelItem;
  order: PanelOrder;
  tab: Tab;
  disabled: boolean;
  onMarkReady: (itemId: number) => void;
  onDeliverUnit: (itemId: number) => void;
}) {
  const left = item.qty - item.deliveredQty;
  const canDeliver =
    !order.cancelled && left > 0 && (tab === "ready" || (tab === "preparing" && item.ready));

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="text-sm">
        <p className="font-medium text-ink">
          {lineLabel(item.productName, item.qty, item.options ?? {})}
          {item.category === "bebida" && (
            <span className="ml-2 rounded bg-soft px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted">
              Bebida
            </span>
          )}
          {item.category === "comida" &&
            tab !== "unpaid" &&
            (item.ready ? (
              <span className="ml-2 rounded bg-brand px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                Listo
              </span>
            ) : (
              <span className="ml-2 rounded bg-gold px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-navy">
                Preparando
              </span>
            ))}
        </p>
        <p className="text-xs text-muted">
          {item.deliveredQty}/{item.qty} entregadas ·{" "}
          {formatMoney(item.deliveredQty * item.unitPrice)} cobradas
        </p>
      </div>
      {tab === "preparing" &&
        item.category === "comida" &&
        !item.ready &&
        !order.cancelled && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onMarkReady(item.id)}
            className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
          >
            Marcar listo
          </button>
        )}
      {canDeliver && (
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
}
