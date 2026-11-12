"use client";

import { useTransition } from "react";
import {
  startItemPreparingAction,
  markItemReadyAction,
  deliverUnitAction,
  type ActionResult,
} from "@/app/actions";
import { optionsLabel } from "@/lib/format";
import type { PanelLine } from "@/lib/types";

export function KanbanBoard({
  waiting,
  preparing,
  ready,
}: {
  waiting: PanelLine[];
  preparing: PanelLine[];
  ready: PanelLine[];
}) {
  const [pendingAction, startTransition] = useTransition();

  function runAction(action: () => Promise<ActionResult>) {
    startTransition(async () => {
      await action();
    });
  }

  return (
    <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-3">
      <KanbanColumn
        title="En espera"
        count={waiting.length}
        lines={waiting}
        disabled={pendingAction}
        onAction={runAction}
      />
      <KanbanColumn
        title="En preparación"
        count={preparing.length}
        lines={preparing}
        disabled={pendingAction}
        onAction={runAction}
      />
      <KanbanColumn
        title="Listo"
        count={ready.length}
        lines={ready}
        disabled={pendingAction}
        onAction={runAction}
      />
    </div>
  );
}

function KanbanColumn({
  title,
  count,
  lines,
  disabled,
  onAction,
}: {
  title: string;
  count: number;
  lines: PanelLine[];
  disabled: boolean;
  onAction: (action: () => Promise<ActionResult>) => void;
}) {
  return (
    <div className="flex flex-col rounded-xl border border-line bg-soft p-3">
      <h3 className="mb-3 flex items-center justify-between text-sm font-bold uppercase tracking-wide text-ink">
        <span>{title}</span>
        <span className="rounded-full bg-navy px-2 py-0.5 text-xs text-gold">
          {count}
        </span>
      </h3>
      {lines.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line bg-card p-4 text-center text-xs text-muted">
          Nada por acá
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {lines.map((line) => (
            <li key={line.id}>
              <LineCard line={line} disabled={disabled} onAction={onAction} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function LineCard({
  line,
  disabled,
  onAction,
}: {
  line: PanelLine;
  disabled: boolean;
  onAction: (action: () => Promise<ActionResult>) => void;
}) {
  const pending = line.qty - line.deliveredQty;

  return (
    <article className="rounded-lg border border-line bg-card p-3">
      <header className="mb-2">
        <h4 className="text-sm font-bold text-ink">
          {line.productName} <span className="text-muted">×{pending}</span>
        </h4>
        <p className="text-xs text-muted">
          {line.orderCode}
        </p>
        {line.options && Object.keys(line.options).length > 0 && (
          <p className="mt-1 text-xs text-muted italic">
            {optionsLabel(line.options)}
          </p>
        )}
      </header>
      <footer className="flex flex-wrap gap-1.5 border-t border-line pt-2">
        {!line.started && !line.ready && line.deliveredQty < line.qty && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAction(() => startItemPreparingAction(line.id))}
            className="rounded bg-brand px-2 py-1 text-[10px] font-semibold text-white disabled:opacity-40"
          >
            Arrancar
          </button>
        )}
        {line.started && !line.ready && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAction(() => markItemReadyAction(line.id))}
            className="rounded bg-gold px-2 py-1 text-[10px] font-semibold text-navy disabled:opacity-40"
          >
            Marcar listo
          </button>
        )}
        {line.ready && line.deliveredQty < line.qty && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAction(() => deliverUnitAction(line.id))}
            className="rounded bg-brand px-2 py-1 text-[10px] font-semibold text-white disabled:opacity-40"
          >
            Entregar uno
          </button>
        )}
      </footer>
    </article>
  );
}
