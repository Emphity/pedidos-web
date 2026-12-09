"use client";

import type { CartLine, CatalogItem } from "@/lib/types";
import { formatMoney } from "@/lib/format";
import { cartTotals, lineIssue, LOW_STOCK, MAX_QTY } from "./cart-utils";

export function OpcionesChips({
  removed,
  added,
  notes,
  light = false,
}: {
  removed: string[];
  added: string[];
  notes: string;
  light?: boolean;
}) {
  if (!removed.length && !added.length && !notes) return null;
  const sin = light ? "text-flag" : "text-[#ff7a8a]";
  const con = light ? "text-[#7a4f00]" : "text-gold";
  return (
    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-sm">
      {removed.map((r) => (
        <span key={`r-${r}`} className={`font-semibold ${sin}`}>
          SIN {r}
        </span>
      ))}
      {added.map((a) => (
        <span key={`a-${a}`} className={`font-semibold ${con}`}>
          CON {a}
        </span>
      ))}
      {notes && (
        <span className={`w-full italic ${light ? "text-tinta" : "text-foreground"}`}>
          “{notes}”
        </span>
      )}
    </div>
  );
}

type Props = {
  lines: CartLine[];
  byId: Map<number, CatalogItem>;
  remainingOf: (p: CatalogItem) => number;
  undo: { name: string } | null;
  onEdit: (line: CartLine) => void;
  onQty: (lineId: string, qty: number) => void;
  onRemove: (lineId: string) => void;
  onUndo: () => void;
  onBackToMenu: () => void;
  onNext: () => void;
};

export function Carrito({
  lines,
  byId,
  remainingOf,
  undo,
  onEdit,
  onQty,
  onRemove,
  onUndo,
  onBackToMenu,
  onNext,
}: Props) {
  const { count, total } = cartTotals(lines, byId);
  const issues = lines.filter((l) => lineIssue(l, byId)).length;

  if (lines.length === 0) {
    return (
      <div className="mt-6 rounded-2xl border border-line bg-card p-6 text-center">
        <p className="font-semibold">Todavía no agregaste nada.</p>
        <p className="mt-1 text-sm text-muted">Elegí algo de la carta para armar tu pedido.</p>
        <button
          type="button"
          onClick={onBackToMenu}
          className="mt-4 min-h-12 rounded-xl bg-gold px-6 font-bold text-background"
        >
          Ver la carta
        </button>
        {undo && <UndoBar name={undo.name} onUndo={onUndo} />}
      </div>
    );
  }

  return (
    <div>
      <h2 className="font-display text-3xl uppercase leading-none">Tu pedido</h2>

      {issues > 0 && (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-flag bg-flag/10 px-3 py-2 text-sm"
        >
          {issues === 1
            ? "Un producto ya no está disponible."
            : `${issues} productos ya no están disponibles.`}{" "}
          Quitalos para poder seguir.
        </p>
      )}

      <ul className="mt-4 flex flex-col gap-3">
        {lines.map((l) => {
          const p = byId.get(l.productId);
          const issue = lineIssue(l, byId);
          const left = p && !issue ? remainingOf(p) : 0;
          const noMore = Boolean(p && !issue && left <= 0);
          return (
            <li
              key={l.lineId}
              className={`rounded-2xl border bg-card p-4 ${
                issue ? "border-flag" : "border-line"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold leading-snug">
                    {p ? p.name : "Producto que ya no está en la carta"}
                  </p>
                  {issue && (
                    <p className="mt-0.5 text-sm font-semibold text-[#ff7a8a]">
                      {issue === "soldout" ? "Se agotó" : "Ya no está en la carta"}
                    </p>
                  )}
                  <OpcionesChips removed={l.removed} added={l.added} notes={l.notes} />
                  {noMore ? (
                    <p className="mt-1 text-xs font-semibold text-gold">
                      Te llevás los últimos: no quedan más.
                    </p>
                  ) : (
                    p &&
                    !issue &&
                    left <= LOW_STOCK && (
                      <p className="mt-1 text-xs font-semibold text-[#ff7a8a]">
                        {left === 1 ? "Queda 1 más." : `Quedan ${left} más.`}
                      </p>
                    )
                  )}
                </div>
                {p && !issue && (
                  <p className="shrink-0 font-mono font-semibold tabular-nums text-gold">
                    {formatMoney(p.price * l.qty)}
                  </p>
                )}
              </div>

              <div className="mt-3 flex items-center justify-between gap-2">
                {issue ? (
                  <span />
                ) : (
                  <div
                    role="group"
                    aria-label={`Cantidad de ${p?.name ?? "producto"}`}
                    className="flex items-center rounded-xl border border-line bg-background"
                  >
                    <button
                      type="button"
                      onClick={() => onQty(l.lineId, l.qty - 1)}
                      aria-label="Una menos"
                      className="h-12 w-12 text-2xl leading-none"
                    >
                      −
                    </button>
                    <span
                      aria-live="polite"
                      className="min-w-7 text-center font-mono tabular-nums"
                    >
                      {l.qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => onQty(l.lineId, Math.min(MAX_QTY, l.qty + 1))}
                      disabled={l.qty >= MAX_QTY}
                      aria-disabled={noMore}
                      aria-label={noMore ? "No quedan más" : "Una más"}
                      className={`h-12 w-12 text-2xl leading-none text-gold disabled:opacity-40 ${
                        noMore ? "opacity-40" : ""
                      }`}
                    >
                      +
                    </button>
                  </div>
                )}
                <div className="flex items-center gap-1">
                  {p && !issue && (p.ingredients.length > 0 || p.extras.length > 0) && (
                    <button
                      type="button"
                      onClick={() => onEdit(l)}
                      className="min-h-12 rounded-xl px-3 text-sm font-semibold text-gold"
                    >
                      Editar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemove(l.lineId)}
                    className="min-h-12 rounded-xl px-3 text-sm font-semibold text-[#ff7a8a]"
                  >
                    Quitar
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <button
        type="button"
        onClick={onBackToMenu}
        className="mt-3 min-h-12 w-full rounded-xl border border-line px-4 font-semibold"
      >
        Seguir agregando
      </button>

      <div className="mt-6 flex items-baseline justify-between border-t border-line pt-4">
        <span className="text-muted">Total</span>
        <span className="font-mono text-2xl font-bold tabular-nums">{formatMoney(total)}</span>
      </div>
      <button
        type="button"
        disabled={issues > 0 || count === 0}
        onClick={onNext}
        className="mt-4 min-h-14 w-full rounded-xl bg-gold px-4 text-lg font-bold text-background disabled:opacity-40"
      >
        Continuar
      </button>
      {undo && <UndoBar name={undo.name} onUndo={onUndo} />}
    </div>
  );
}

export function UndoBar({ name, onUndo }: { name: string; onUndo: () => void }) {
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-line bg-soft px-4 py-2 shadow-xl"
    >
      <span className="text-sm">Quitaste {name}.</span>
      <button
        type="button"
        onClick={onUndo}
        className="min-h-12 rounded-xl px-3 font-bold text-gold"
      >
        Deshacer
      </button>
    </div>
  );
}
