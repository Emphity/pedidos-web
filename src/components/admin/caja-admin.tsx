"use client";

import type { AdjustmentView, CashLine } from "@/lib/admin";
import { formatMoney } from "@/lib/format";
import { PendingAdjustmentsList } from "@/components/staff/adjustments";
import { ToastProvider } from "@/components/staff/toast";

const METHOD_LABEL = { efectivo: "Efectivo", transferencia: "Transferencia" };

export function CajaAdmin({
  lines,
  adjustments,
}: {
  lines: CashLine[];
  adjustments: AdjustmentView[];
}) {
  const total: Omit<CashLine, "payment"> = lines.reduce(
    (t, l) => ({
      orders: t.orders + l.orders,
      sales: t.sales + l.sales,
      refunded: t.refunded + l.refunded,
      collectedExtra: t.collectedExtra + l.collectedExtra,
      pendingRefund: t.pendingRefund + l.pendingRefund,
      pendingCollect: t.pendingCollect + l.pendingCollect,
      net: t.net + l.net,
    }),
    {
      orders: 0,
      sales: 0,
      refunded: 0,
      collectedExtra: 0,
      pendingRefund: 0,
      pendingCollect: 0,
      net: 0,
    },
  );

  return (
    <ToastProvider>
      <div className="flex flex-col gap-8">
        <section aria-label="Resumen de caja">
          <p className="mb-4 text-muted">
            &ldquo;Debería haber&rdquo; es lo que tendría que estar en la caja
            (o en la cuenta): ventas, menos lo devuelto, más lo cobrado extra.
          </p>
          <div className="grid gap-4 lg:grid-cols-3">
            {lines.map((l) => (
              <CashCard
                key={l.payment}
                title={METHOD_LABEL[l.payment]}
                line={l}
              />
            ))}
            <CashCard title="Total" line={total} highlight />
          </div>
        </section>

        <section aria-labelledby="titulo-pendientes">
          <h2
            id="titulo-pendientes"
            className="mb-3 flex items-center gap-3 font-display text-2xl uppercase tracking-wide"
          >
            Diferencias pendientes
            <span
              className={`rounded-full px-3 font-mono text-base font-bold tabular-nums ${
                adjustments.length > 0
                  ? "bg-amber-400 text-black"
                  : "bg-soft text-muted"
              }`}
            >
              {adjustments.length}
            </span>
          </h2>
          <PendingAdjustmentsList adjustments={adjustments} />
        </section>
      </div>
    </ToastProvider>
  );
}

function CashCard({
  title,
  line,
  highlight = false,
}: {
  title: string;
  line: Omit<CashLine, "payment">;
  highlight?: boolean;
}) {
  const rows: [string, string, string?][] = [
    ["Pedidos cobrados", String(line.orders)],
    ["Ventas", formatMoney(line.sales)],
    ["Devuelto", formatMoney(line.refunded)],
    ["Cobrado extra", formatMoney(line.collectedExtra)],
    [
      "Pendiente de devolver",
      formatMoney(line.pendingRefund),
      line.pendingRefund > 0 ? "text-amber-300" : undefined,
    ],
    [
      "Pendiente de cobrar",
      formatMoney(line.pendingCollect),
      line.pendingCollect > 0 ? "text-sky-300" : undefined,
    ],
  ];

  return (
    <article
      className={`rounded-2xl border-2 bg-card p-5 ${
        highlight ? "border-gold" : "border-line"
      }`}
    >
      <h3 className="font-display text-2xl uppercase tracking-wide">{title}</h3>
      <p className="mt-3 text-sm font-bold uppercase tracking-wide text-gold">
        Debería haber
      </p>
      <p className="font-mono text-5xl font-bold tabular-nums">
        {formatMoney(line.net)}
      </p>
      <dl className="mt-4 flex flex-col gap-1">
        {rows.map(([label, value, color]) => (
          <div
            key={label}
            className="flex items-baseline justify-between gap-3 border-t border-line py-2"
          >
            <dt className="text-muted">{label}</dt>
            <dd className={`font-mono text-lg font-semibold tabular-nums ${color ?? ""}`}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </article>
  );
}
