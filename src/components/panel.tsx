"use client";

import Link from "next/link";
import { OrderForm } from "@/components/order-form";
import { KanbanBoard } from "@/components/kanban-board";
import { formatMoney } from "@/lib/format";
import type { PanelOrder, PanelLine, CatalogItem } from "@/lib/types";

export function Panel({
  unpaidCount,
  lines,
  delivered,
  cancelled,
  catalog,
}: {
  unpaidCount: number;
  lines: {
    waiting: PanelLine[];
    preparing: PanelLine[];
    ready: PanelLine[];
  };
  delivered: PanelOrder[];
  cancelled: PanelOrder[];
  catalog: CatalogItem[];
}) {
  const totalKanban =
    lines.waiting.length + lines.preparing.length + lines.ready.length;
  const totalFinal = delivered.length + cancelled.length;

  return (
    <div>
      {totalKanban > 0 ? (
        <KanbanBoard
          waiting={lines.waiting}
          preparing={lines.preparing}
          ready={lines.ready}
        />
      ) : (
        <div className="rounded-xl border border-dashed border-line bg-card p-8 text-center">
          {unpaidCount > 0 ? (
            <Link
              href="/mozo/pagos"
              className="text-sm font-semibold text-brand underline-offset-4 hover:underline"
            >
              Confirmá el pago de{" "}
              {unpaidCount === 1 ? "1 pedido" : `${unpaidCount} pedidos`} — ir a
              Pagos
            </Link>
          ) : (
            <p className="text-sm text-muted">No hay pedidos en proceso.</p>
          )}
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
