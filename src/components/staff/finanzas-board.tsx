"use client";

import { useEffect, useMemo, useOptimistic, useState } from "react";
import Link from "next/link";
import {
  acceptPaymentAction,
  cancelOrderAction,
  rejectPaymentAction,
} from "@/app/actions";
import { elapsedLabel, formatMoney, statusLabel } from "@/lib/format";
import type { AdjustmentView } from "@/lib/admin";
import type { CatalogItem, StaffOrder } from "@/lib/types";
import {
  AdjustmentModal,
  PendingAdjustmentsPanel,
  type AdjustTarget,
} from "./adjustments";
import { CartaPanel } from "./carta-panel";
import { Modal } from "./modal";
import { OrderLines } from "./order-lines";
import { ToastProvider } from "./toast";
import { useNow } from "./use-now";
import { useRun } from "./use-run";
import { digitsToInt } from "./use-submit";

type Lists = { pending: StaffOrder[]; rejected: StaffOrder[] };
type Change =
  | { type: "remove"; id: number }
  | { type: "reject"; id: number; reason: string };

function reduceLists(state: Lists, change: Change): Lists {
  if (change.type === "remove") {
    return {
      pending: state.pending.filter((o) => o.id !== change.id),
      rejected: state.rejected.filter((o) => o.id !== change.id),
    };
  }
  const moved = state.pending.find((o) => o.id === change.id);
  return {
    pending: state.pending.filter((o) => o.id !== change.id),
    rejected: moved
      ? [
          {
            ...moved,
            status: "rechazado" as const,
            rejectionReason: change.reason,
          },
          ...state.rejected,
        ]
      : state.rejected,
  };
}

const QUICK_REASONS = [
  "No encontramos la transferencia",
  "El monto no coincide",
] as const;

type Tab = "verificar" | "rechazados" | "aprobados";

function matches(o: StaffOrder, query: string): boolean {
  const q = query.trim().toLowerCase().replace(/^#/, "");
  if (!q) return true;
  return (
    String(o.number).includes(q) ||
    o.customerName.toLowerCase().includes(q) ||
    (o.transferName ?? "").toLowerCase().includes(q)
  );
}

export function FinanzasBoard(props: {
  pending: StaffOrder[];
  rejected: StaffOrder[];
  approved: StaffOrder[];
  catalog: CatalogItem[];
  adjustments: AdjustmentView[];
}) {
  return (
    <ToastProvider>
      <Board {...props} />
    </ToastProvider>
  );
}

function Board({
  pending,
  rejected,
  approved,
  catalog,
  adjustments,
}: {
  pending: StaffOrder[];
  rejected: StaffOrder[];
  approved: StaffOrder[];
  catalog: CatalogItem[];
  adjustments: AdjustmentView[];
}) {
  const { run, pending: busy } = useRun();
  const now = useNow();
  const base = useMemo(() => ({ pending, rejected }), [pending, rejected]);
  const [lists, applyChange] = useOptimistic(base, reduceLists);

  const [tab, setTab] = useState<Tab>("verificar");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [rejectTarget, setRejectTarget] = useState<StaffOrder | null>(null);
  const [cancelTarget, setCancelTarget] = useState<StaffOrder | null>(null);
  const [acceptTarget, setAcceptTarget] = useState<StaffOrder | null>(null);
  const [cartaOpen, setCartaOpen] = useState(false);
  const [adjTarget, setAdjTarget] = useState<AdjustTarget | null>(null);

  function openAdjust(o: StaffOrder, extra: Partial<AdjustTarget> = {}) {
    setAdjTarget({
      orderId: o.id,
      number: o.number,
      customerName: o.customerName,
      payment: o.payment,
      ...extra,
    });
  }

  const visiblePending = lists.pending.filter((o) => matches(o, query));
  const visibleRejected = lists.rejected.filter((o) => matches(o, query));
  const visibleApproved = approved.filter((o) => matches(o, query));
  const selected =
    visiblePending.find((o) => o.id === selectedId) ?? visiblePending[0] ?? null;
  const soldOut = catalog.filter((p) => !p.available).length;

  function selectNeighbor(id: number) {
    const i = visiblePending.findIndex((o) => o.id === id);
    const neighbor = visiblePending[i + 1] ?? visiblePending[i - 1];
    setSelectedId(neighbor?.id ?? null);
  }

  function accept(o: StaffOrder) {
    setAcceptTarget(null);
    selectNeighbor(o.id);
    run({
      optimistic: () => applyChange({ type: "remove", id: o.id }),
      action: () => acceptPaymentAction(o.id),
      success: { message: `Pago del #${o.number} aceptado. Pasó a cocina.` },
    });
  }

  function reject(o: StaffOrder, reason: string) {
    selectNeighbor(o.id);
    setRejectTarget(null);
    run({
      optimistic: () => applyChange({ type: "reject", id: o.id, reason }),
      action: () => rejectPaymentAction(o.id, reason),
      success: { message: `Pedido #${o.number} rechazado: ${reason}` },
    });
  }

  function cancel(o: StaffOrder) {
    selectNeighbor(o.id);
    setCancelTarget(null);
    run({
      optimistic: () => applyChange({ type: "remove", id: o.id }),
      action: () => cancelOrderAction(o.id),
      success: { message: `Pedido #${o.number} cancelado` },
    });
  }

  // Atajos: ↑/↓ mover, A aceptar, R rechazar.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.repeat || e.defaultPrevented) return;
      if (rejectTarget || cancelTarget || acceptTarget || adjTarget || document.querySelector("dialog[open]") !== null) return;
      if (tab !== "verificar") return;
      const t = e.target;
      if (
        t instanceof HTMLInputElement ||
        t instanceof HTMLTextAreaElement ||
        t instanceof HTMLSelectElement ||
        (t instanceof HTMLElement && t.isContentEditable)
      )
        return;
      const list = lists.pending.filter((o) => matches(o, query));
      if (list.length === 0) return;
      const current = list.find((o) => o.id === selectedId) ?? list[0];
      const i = list.indexOf(current);
      const key = e.key.toLowerCase();
      if (key === "arrowdown" || key === "arrowup") {
        e.preventDefault();
        const nextItem =
          list[Math.min(list.length - 1, Math.max(0, i + (key === "arrowdown" ? 1 : -1)))];
        setSelectedId(nextItem.id);
        document
          .getElementById(`pedido-${nextItem.id}`)
          ?.scrollIntoView({ block: "nearest" });
      } else if (key === "a" && !busy) {
        e.preventDefault();
        setAcceptTarget(current);
      } else if (key === "r" && !busy) {
        e.preventDefault();
        setRejectTarget(current);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "verificar", label: "Por verificar", count: lists.pending.length },
    { id: "rechazados", label: "Rechazados", count: lists.rejected.length },
    { id: "aprobados", label: "Aprobados recientes", count: approved.length },
  ];

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-1 flex-col gap-4 px-4 py-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href="/finanzas/papel"
          className="flex min-h-12 items-center rounded-lg border border-gold px-4 font-semibold text-gold hover:bg-gold hover:text-background"
        >
          Cargar pedidos en papel
        </Link>
        <div role="tablist" aria-label="Secciones" className="flex flex-wrap gap-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls="panel-finanzas"
              onClick={() => setTab(t.id)}
              className={`flex min-h-12 items-center gap-2 rounded-lg px-4 text-base font-semibold ${
                tab === t.id
                  ? "bg-gold text-background"
                  : "border border-line text-muted hover:text-foreground"
              }`}
            >
              {t.label}
              <span
                className={`rounded-full px-2 font-mono text-sm tabular-nums ${
                  tab === t.id ? "bg-background/20" : "bg-soft"
                }`}
              >
                {t.count}
              </span>
            </button>
          ))}
        </div>

        <label className="ml-auto flex items-center">
          <span className="sr-only">Buscar por número, nombre o titular</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar nº, nombre o titular"
            className="min-h-12 w-72 rounded-lg border border-line bg-card px-4 text-base outline-none focus:border-gold"
          />
        </label>

        <button
          type="button"
          aria-expanded={cartaOpen}
          aria-controls="panel-carta"
          onClick={() => setCartaOpen((v) => !v)}
          className="flex min-h-12 items-center gap-2 rounded-lg border border-line px-4 text-base font-semibold hover:border-gold"
        >
          Carta
          {soldOut > 0 && (
            <span className="rounded-full bg-flag px-2 font-mono text-sm tabular-nums text-white">
              {soldOut} agotado{soldOut === 1 ? "" : "s"}
            </span>
          )}
        </button>
      </div>

      <PendingAdjustmentsPanel adjustments={adjustments} />

      <div className="flex flex-1 flex-col gap-4 lg:flex-row lg:items-start">
        <div
          role="tabpanel"
          id="panel-finanzas"
          aria-labelledby={`tab-${tab}`}
          className="min-w-0 flex-1"
        >
          {tab === "verificar" && (
            <>
              {visiblePending.length === 0 ? (
                <Empty
                  title={
                    query
                      ? "Ningún pedido por verificar coincide con la búsqueda."
                      : "No hay pagos por verificar."
                  }
                  hint={
                    query
                      ? "Probá con otro número o con el nombre del titular."
                      : "Cuando alguien envíe un pedido aparece acá, el más viejo primero."
                  }
                />
              ) : (
                <ul className="flex flex-col gap-4">
                  {visiblePending.map((o) => (
                    <li key={o.id}>
                      <PendingCard
                        order={o}
                        now={now}
                        selected={selected?.id === o.id}
                        busy={busy}
                        onSelect={() => setSelectedId(o.id)}
                        onAccept={() =>
                          o.payment === "transferencia" ? accept(o) : setAcceptTarget(o)
                        }
                        onReject={() => setRejectTarget(o)}
                        onCancel={() => setCancelTarget(o)}
                        onAdjust={() => openAdjust(o)}
                      />
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-4 text-sm text-muted">
                Atajos: <Kbd>↑</Kbd> <Kbd>↓</Kbd> moverse · <Kbd>A</Kbd> aceptar ·{" "}
                <Kbd>R</Kbd> rechazar
              </p>
            </>
          )}

          {tab === "rechazados" &&
            (visibleRejected.length === 0 ? (
              <Empty
                title="No hay pedidos rechazados."
                hint="Si rechazás un pago, queda acá hasta que el cliente corrija el titular y lo reenvíe."
              />
            ) : (
              <ul className="grid gap-3 xl:grid-cols-2">
                {visibleRejected.map((o) => (
                  <li
                    key={o.id}
                    className="rounded-2xl border border-line bg-card p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-display text-4xl text-flag">
                          #{o.number}
                        </p>
                        <p className="text-lg font-semibold">{o.customerName}</p>
                        {o.transferName && (
                          <p className="text-muted">
                            Titular: <b className="text-foreground">{o.transferName}</b>
                          </p>
                        )}
                      </div>
                      <p className="font-mono text-2xl font-bold tabular-nums">
                        {formatMoney(o.total)}
                      </p>
                    </div>
                    <p className="mt-3 rounded-lg bg-flag/15 px-3 py-2 text-flag">
                      Motivo: {o.rejectionReason ?? "sin motivo"}
                    </p>
                    <p className="mt-2 text-sm text-muted">
                      Esperando que el cliente corrija y reenvíe.
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setCancelTarget(o)}
                      className="mt-3 min-h-12 rounded-lg border border-line px-4 font-semibold text-muted hover:border-flag hover:text-flag disabled:opacity-40"
                    >
                      Cancelar pedido
                    </button>
                  </li>
                ))}
              </ul>
            ))}

          {tab === "aprobados" &&
            (visibleApproved.length === 0 ? (
              <Empty
                title="Todavía no hay pagos aprobados."
                hint="Los últimos 30 aceptados aparecen acá."
              />
            ) : (
              <ul className="grid gap-2 xl:grid-cols-2">
                {visibleApproved.map((o) => (
                  <li
                    key={o.id}
                    className="flex items-center gap-4 rounded-xl border border-line bg-card px-4 py-3"
                  >
                    <span className="w-20 font-display text-3xl text-gold">
                      #{o.number}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">
                        {o.customerName}
                      </span>
                      <span className="text-sm text-muted">
                        {o.payment === "transferencia"
                          ? `Transferencia${o.transferName ? ` · ${o.transferName}` : ""}`
                          : "Efectivo"}
                        {o.paidAt && now > 0 && ` · ${elapsedLabel(o.paidAt, now)}`}
                      </span>
                    </span>
                    <span className="rounded-full border border-line px-3 py-1 text-sm text-muted">
                      {statusLabel(o.status)}
                    </span>
                    <span className="font-mono font-bold tabular-nums">
                      {formatMoney(o.total)}
                    </span>
                    <button
                      type="button"
                      onClick={() => openAdjust(o)}
                      className="min-h-12 rounded-lg border border-line px-3 text-sm font-semibold text-muted hover:border-gold hover:text-foreground"
                    >
                      Diferencia de plata
                    </button>
                  </li>
                ))}
              </ul>
            ))}
        </div>

        {cartaOpen && (
          <aside
            id="panel-carta"
            aria-label="Carta"
            className="w-full shrink-0 rounded-2xl border border-line bg-card p-4 lg:sticky lg:top-4 lg:w-96"
          >
            <h2 className="mb-1 font-display text-2xl uppercase tracking-wide">
              Carta
            </h2>
            <p className="mb-4 text-sm text-muted">
              Lo que marques como agotado deja de poder pedirse al instante.
            </p>
            <CartaPanel catalog={catalog} />
          </aside>
        )}
      </div>

      <Modal
        open={acceptTarget !== null}
        onClose={() => setAcceptTarget(null)}
        title={acceptTarget ? `Aceptar pago #${acceptTarget.number}` : "Aceptar pago"}
      >
        {acceptTarget && (
          <div className="flex flex-col gap-5">
            <div>
              <p className="text-2xl font-semibold">{acceptTarget.customerName}</p>
              <p className="mt-1 font-mono text-6xl font-bold tabular-nums text-gold">
                {formatMoney(acceptTarget.total)}
              </p>
              <p className="mt-2 text-lg">
                {acceptTarget.payment === "transferencia"
                  ? "Transferencia"
                  : "Efectivo"}
              </p>
            </div>
            {acceptTarget.payment === "transferencia" ? (
              <div className="rounded-xl border-2 border-gold/60 bg-gold/10 px-4 py-3">
                <p className="text-sm font-bold uppercase tracking-wide text-gold">
                  Titular
                </p>
                <p className="break-words font-display text-3xl uppercase tracking-wide text-gold">
                  {acceptTarget.transferName || "Sin titular"}
                </p>
              </div>
            ) : (
              <CashHelper
                key={acceptTarget.id}
                total={acceptTarget.total}
                onNote={(kind, amount) => {
                  const o = acceptTarget;
                  setAcceptTarget(null);
                  openAdjust(o, {
                    kind,
                    amount,
                    payment: "efectivo",
                    alsoAccept: () => acceptPaymentAction(o.id),
                  });
                }}
              />
            )}
            {/* Aceptar va primero en el DOM (recibe el foco inicial); row-reverse lo deja a la derecha. */}
            <div className="flex flex-row-reverse justify-start gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => accept(acceptTarget)}
                className="min-h-14 rounded-xl bg-gold px-8 text-xl font-bold text-background hover:brightness-110 disabled:opacity-40"
              >
                Aceptar pago
              </button>
              <button
                type="button"
                onClick={() => setAcceptTarget(null)}
                className="min-h-14 rounded-xl border border-line px-6 text-lg font-semibold"
              >
                Volver
              </button>
            </div>
          </div>
        )}
      </Modal>

      <AdjustmentModal target={adjTarget} onClose={() => setAdjTarget(null)} />

      <Modal
        open={rejectTarget !== null}
        onClose={() => setRejectTarget(null)}
        title={rejectTarget ? `Rechazar #${rejectTarget.number}` : "Rechazar"}
      >
        {rejectTarget && (
          <RejectForm
            order={rejectTarget}
            busy={busy}
            onCancel={() => setRejectTarget(null)}
            onConfirm={(reason) => reject(rejectTarget, reason)}
          />
        )}
      </Modal>

      <Modal
        open={cancelTarget !== null}
        onClose={() => setCancelTarget(null)}
        title={cancelTarget ? `Cancelar #${cancelTarget.number}` : "Cancelar"}
      >
        {cancelTarget && (
          <div className="flex flex-col gap-5">
            <p className="text-lg">
              El pedido de <b>{cancelTarget.customerName}</b> (
              {formatMoney(cancelTarget.total)}) se cancela y no se puede
              reactivar. Si solo falta corregir el pago, usá Rechazar.
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="min-h-12 rounded-lg border border-line px-5 font-semibold"
              >
                Volver
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => cancel(cancelTarget)}
                className="min-h-12 rounded-lg bg-flag px-5 font-bold text-white disabled:opacity-40"
              >
                Cancelar pedido
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// Ayuda para el vuelto: "¿Con cuánto pagó?" es opcional y no bloquea nada.
function CashHelper({
  total,
  onNote,
}: {
  total: number;
  onNote: (kind: "devolver" | "cobrar", amount: number) => void;
}) {
  const [given, setGiven] = useState("");
  const paid = digitsToInt(given);
  const diff = paid - total;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-lg">
        ¿Ya cobraste{" "}
        <b className="font-mono tabular-nums">{formatMoney(total)}</b> en
        efectivo?
      </p>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">
          ¿Con cuánto pagó?{" "}
          <span className="font-normal text-muted">(opcional)</span>
        </span>
        <input
          inputMode="numeric"
          autoComplete="off"
          value={given}
          onChange={(e) => setGiven(e.target.value.replace(/\D/g, ""))}
          placeholder="Ej: 5000"
          className="min-h-14 rounded-xl border border-line bg-background px-4 font-mono text-3xl tabular-nums outline-none focus:border-gold"
        />
      </label>
      <div role="status" aria-live="polite">
        {paid > 0 && diff >= 0 && (
          <p className="rounded-xl border-2 border-emerald-400 bg-emerald-400/10 px-4 py-3 font-mono text-3xl font-bold tabular-nums text-emerald-300">
            {diff === 0 ? "Justo, sin vuelto" : `Vuelto: ${formatMoney(diff)}`}
          </p>
        )}
        {paid > 0 && diff < 0 && (
          <p className="rounded-xl border-2 border-flag bg-flag/15 px-4 py-3 font-mono text-3xl font-bold tabular-nums text-flag">
            Faltan {formatMoney(-diff)}
          </p>
        )}
      </div>
      {paid > 0 && diff < 0 && (
        <button
          type="button"
          onClick={() => onNote("cobrar", -diff)}
          className="min-h-12 rounded-lg border-2 border-sky-400 px-4 text-lg font-bold text-sky-300 hover:bg-sky-400 hover:text-black"
        >
          Anotar diferencia: nos debe {formatMoney(-diff)}
        </button>
      )}
      {paid > 0 && diff > 0 && (
        <button
          type="button"
          onClick={() => onNote("devolver", diff)}
          className="min-h-12 rounded-lg border-2 border-amber-400 px-4 text-lg font-bold text-amber-300 hover:bg-amber-400 hover:text-black"
        >
          No tengo vuelto: anotar {formatMoney(diff)} a devolver
        </button>
      )}
    </div>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="rounded border border-line bg-card px-1.5 py-0.5 font-mono text-xs">
      {children}
    </kbd>
  );
}

function Empty({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-6 py-16 text-center">
      <p className="text-xl font-semibold">{title}</p>
      <p className="mt-2 text-muted">{hint}</p>
    </div>
  );
}

function PendingCard({
  order: o,
  now,
  selected,
  busy,
  onSelect,
  onAccept,
  onReject,
  onCancel,
  onAdjust,
}: {
  order: StaffOrder;
  now: number;
  selected: boolean;
  busy: boolean;
  onSelect: () => void;
  onAccept: () => void;
  onReject: () => void;
  onCancel: () => void;
  onAdjust: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const transfer = o.payment === "transferencia";

  return (
    <article
      id={`pedido-${o.id}`}
      aria-current={selected ? "true" : undefined}
      onClick={onSelect}
      className={`rounded-2xl border bg-card p-5 transition-colors ${
        selected ? "border-gold ring-2 ring-gold" : "border-line"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-5">
          <p className="font-display text-7xl leading-none text-gold">
            #{o.number}
          </p>
          <div>
            <p className="text-2xl font-semibold">{o.customerName}</p>
            <p className="text-muted">
              {o.tableLabel ? `Mesa ${o.tableLabel}` : "Sin mesa"}
              {now > 0 && ` · ${elapsedLabel(o.createdAt, now)}`}
            </p>
            <span
              className={`mt-2 inline-block rounded-full border px-3 py-1 text-sm font-bold uppercase tracking-wide ${
                transfer
                  ? "border-gold text-gold"
                  : "border-line text-foreground"
              }`}
            >
              {transfer ? "Transferencia" : "Efectivo"}
            </span>
          </div>
        </div>
        <div className="text-right">
          <p className="text-sm uppercase tracking-wide text-muted">Total</p>
          <p className="font-mono text-5xl font-bold tabular-nums">
            {formatMoney(o.total)}
          </p>
        </div>
      </div>

      {transfer ? (
        <div className="mt-4 rounded-xl border-2 border-gold/60 bg-gold/10 px-5 py-4">
          <p className="text-sm font-bold uppercase tracking-wide text-gold">
            Buscá este titular en el home banking
          </p>
          <p className="mt-1 break-words font-display text-5xl uppercase leading-tight tracking-wide text-gold">
            {o.transferName || "Sin titular"}
          </p>
        </div>
      ) : (
        <p className="mt-4 rounded-xl border border-line bg-background px-5 py-3 text-lg">
          Cobrá <b className="font-mono tabular-nums">{formatMoney(o.total)}</b>{" "}
          en efectivo antes de aceptar.
        </p>
      )}

      <div className="mt-4 text-muted">
        <OrderLines lines={o.lines} size="sm" />
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={(e) => {
            e.stopPropagation();
            onAccept();
          }}
          className="min-h-14 rounded-xl bg-gold px-8 text-xl font-bold text-background hover:brightness-110 disabled:opacity-40"
        >
          Aceptar pago
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={(e) => {
            e.stopPropagation();
            onReject();
          }}
          className="min-h-14 rounded-xl border-2 border-flag px-6 text-lg font-bold text-flag hover:bg-flag hover:text-white disabled:opacity-40"
        >
          Rechazar
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={(e) => {
            e.stopPropagation();
            onAdjust();
          }}
          className="min-h-12 rounded-lg border border-line px-4 font-semibold text-muted hover:border-gold hover:text-foreground disabled:opacity-40"
        >
          Diferencia de plata
        </button>
        <div className="relative ml-auto">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((v) => !v);
            }}
            onBlur={(e) => {
              if (!e.currentTarget.parentElement?.contains(e.relatedTarget))
                setMenuOpen(false);
            }}
            className="min-h-12 rounded-lg border border-line px-4 font-semibold text-muted hover:text-foreground"
          >
            Más
          </button>
          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 z-10 mt-1 w-48 rounded-lg border border-line bg-background p-1 shadow-xl"
            >
              <button
                type="button"
                role="menuitem"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                  onCancel();
                }}
                className="min-h-12 w-full rounded-md px-3 text-left font-semibold text-flag hover:bg-flag/15"
              >
                Cancelar pedido
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

function RejectForm({
  order,
  busy,
  onCancel,
  onConfirm,
}: {
  order: StaffOrder;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [choice, setChoice] = useState<string>(QUICK_REASONS[0]);
  const [other, setOther] = useState("");
  const isOther = choice === "otro";
  const reason = isOther ? other.trim() : choice;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (reason) onConfirm(reason);
      }}
    >
      <p className="text-muted">
        {order.customerName} verá el motivo y podrá corregir el titular para
        reenviar el pedido.
      </p>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Motivo del rechazo</legend>
        {[...QUICK_REASONS, "otro"].map((r) => (
          <label
            key={r}
            className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border px-4 text-lg font-semibold ${
              choice === r ? "border-gold bg-gold/10" : "border-line"
            }`}
          >
            <input
              type="radio"
              name="motivo"
              value={r}
              checked={choice === r}
              onChange={() => setChoice(r)}
              className="size-5 accent-[#ffc61a]"
            />
            {r === "otro" ? "Otro…" : r}
          </label>
        ))}
      </fieldset>
      {isOther && (
        <label className="flex flex-col gap-1">
          <span className="text-sm text-muted">Escribí el motivo</span>
          <textarea
            autoFocus
            value={other}
            onChange={(e) => setOther(e.target.value)}
            maxLength={140}
            rows={2}
            className="rounded-lg border border-line bg-background px-3 py-2 text-lg outline-none focus:border-gold"
          />
        </label>
      )}
      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-12 rounded-lg border border-line px-5 font-semibold"
        >
          Volver
        </button>
        <button
          type="submit"
          disabled={busy || !reason}
          className="min-h-12 rounded-lg bg-flag px-5 font-bold text-white disabled:opacity-40"
        >
          Rechazar pedido #{order.number}
        </button>
      </div>
    </form>
  );
}
