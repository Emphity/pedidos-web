"use client";

import { useMemo, useOptimistic, useState } from "react";
import { deliverOrderAction, undoDeliverAction } from "@/app/actions";
import { elapsedLabel } from "@/lib/format";
import type { StaffOrder } from "@/lib/types";
import { OrderLines } from "./order-lines";
import { ToastProvider } from "./toast";
import { useNow } from "./use-now";
import { useRun } from "./use-run";

type Lists = { ready: StaffOrder[]; delivered: StaffOrder[] };
type Change = { type: "deliver"; id: number } | { type: "undo"; id: number };

function reduceLists(s: Lists, c: Change): Lists {
  if (c.type === "deliver") {
    const o = s.ready.find((x) => x.id === c.id);
    if (!o) return s;
    return {
      ready: s.ready.filter((x) => x.id !== c.id),
      delivered: [
        { ...o, status: "entregado" as const, deliveredAt: new Date().toISOString() },
        ...s.delivered,
      ].slice(0, 20),
    };
  }
  const o = s.delivered.find((x) => x.id === c.id);
  if (!o) return s;
  return {
    delivered: s.delivered.filter((x) => x.id !== c.id),
    ready: [...s.ready, { ...o, status: "listo" as const, deliveredAt: null }].sort(
      (a, b) => (a.readyAt ?? "").localeCompare(b.readyAt ?? ""),
    ),
  };
}

function matchesNumber(o: StaffOrder, query: string): boolean {
  const q = query.trim().replace(/^#/, "");
  return !q || String(o.number).includes(q);
}

export function MostradorBoard(props: {
  ready: StaffOrder[];
  delivered: StaffOrder[];
}) {
  return (
    <ToastProvider>
      <Board {...props} />
    </ToastProvider>
  );
}

function Board({
  ready,
  delivered,
}: {
  ready: StaffOrder[];
  delivered: StaffOrder[];
}) {
  const { run, pending } = useRun();
  const now = useNow();
  const base = useMemo(() => ({ ready, delivered }), [ready, delivered]);
  const [lists, applyChange] = useOptimistic(base, reduceLists);
  const [query, setQuery] = useState("");

  const visibleReady = lists.ready.filter((o) => matchesNumber(o, query));
  const visibleDelivered = lists.delivered.filter((o) =>
    matchesNumber(o, query),
  );

  function undo(o: StaffOrder) {
    run({
      optimistic: () => applyChange({ type: "undo", id: o.id }),
      action: () => undoDeliverAction(o.id),
      success: { message: `#${o.number} volvió a Listos para entregar` },
    });
  }

  function deliver(o: StaffOrder) {
    run({
      optimistic: () => applyChange({ type: "deliver", id: o.id }),
      action: () => deliverOrderAction(o.id),
      success: {
        message: `#${o.number} entregado a ${o.customerName}`,
        actionLabel: "Deshacer",
        onAction: () => undo(o),
        durationMs: 8000,
      },
    });
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-5xl uppercase tracking-wide">
          Listos para entregar
          <span className="ml-4 rounded-full bg-soft px-4 font-mono text-3xl tabular-nums">
            {lists.ready.length}
          </span>
        </h1>
        <label>
          <span className="sr-only">Buscar por número de pedido</span>
          <input
            type="search"
            inputMode="numeric"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por número"
            className="min-h-14 w-64 rounded-lg border border-line bg-card px-4 text-xl outline-none focus:border-gold"
          />
        </label>
      </div>

      {visibleReady.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line px-6 py-16 text-center">
          <p className="text-2xl font-semibold">
            {query
              ? "Ningún pedido listo tiene ese número."
              : "No hay pedidos listos para entregar."}
          </p>
          <p className="mt-2 text-lg text-muted">
            {query
              ? "Revisá el número o borrá la búsqueda."
              : "Cuando cocina marque uno como listo aparece acá."}
          </p>
        </div>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {visibleReady.map((o) => (
            <li
              key={o.id}
              className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5"
            >
              <div className="flex items-start justify-between gap-4">
                <p className="font-display text-9xl leading-none text-gold">
                  {o.number}
                </p>
                <div className="text-right">
                  <p className="text-3xl font-semibold">{o.customerName}</p>
                  <p className="text-xl text-muted">
                    {o.tableLabel ? `Mesa ${o.tableLabel}` : "Sin mesa"}
                  </p>
                  {o.readyAt && now > 0 && (
                    <p className="text-muted">
                      Listo {elapsedLabel(o.readyAt, now)}
                    </p>
                  )}
                </div>
              </div>
              <OrderLines lines={o.lines} size="md" />
              <button
                type="button"
                disabled={pending}
                onClick={() => deliver(o)}
                className="mt-auto min-h-20 rounded-xl bg-gold text-3xl font-bold text-background hover:brightness-110 disabled:opacity-40"
              >
                Entregar
              </button>
            </li>
          ))}
        </ul>
      )}

      <section aria-labelledby="entregados">
        <h2
          id="entregados"
          className="mb-3 font-display text-3xl uppercase tracking-wide"
        >
          Entregados recientes
        </h2>
        {visibleDelivered.length === 0 ? (
          <p className="text-muted">
            {query
              ? "Ningún entregado tiene ese número."
              : "Todavía no entregaste ninguno."}
          </p>
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            {visibleDelivered.map((o) => (
              <li
                key={o.id}
                className="flex items-center gap-4 rounded-xl border border-line bg-card px-4 py-2"
              >
                <span className="w-20 font-display text-3xl text-muted">
                  #{o.number}
                </span>
                <span className="min-w-0 flex-1 truncate font-semibold">
                  {o.customerName}
                  {o.deliveredAt && now > 0 && (
                    <span className="ml-2 font-normal text-muted">
                      {elapsedLabel(o.deliveredAt, now)}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => undo(o)}
                  className="min-h-12 rounded-lg border border-line px-4 font-semibold text-muted hover:border-gold hover:text-gold disabled:opacity-40"
                >
                  Deshacer
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
