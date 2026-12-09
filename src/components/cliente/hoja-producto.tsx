"use client";

import { useEffect, useRef, useState } from "react";
import type { CatalogItem } from "@/lib/types";
import { formatMoney } from "@/lib/format";
import type { SheetDraft } from "./storage";
import { MAX_NOTES, MAX_QTY } from "./cart-utils";

type Props = {
  product: CatalogItem;
  draft: SheetDraft;
  maxQty: number; // lo que queda libre (más lo de la línea que se edita)
  onChange: (d: SheetDraft) => void;
  onClose: () => void;
  onConfirm: () => void;
};

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function toggle(list: string[], item: string): string[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

export function HojaProducto({ product, draft, maxQty, onChange, onClose, onConfirm }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const [dragY, setDragY] = useState(0);
  const startY = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    closeRef.current = onClose;
  });

  // foco: entra a la hoja, queda atrapado y vuelve al botón que la abrió
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => {
      document.body.style.overflow = prevOverflow;
      if (opener && document.contains(opener)) opener.focus();
    };
  }, []);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.stopPropagation();
      closeRef.current();
      return;
    }
    if (e.key !== "Tab") return;
    const nodes = dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
    if (!nodes || nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  const editing = Boolean(draft.lineId);
  const max = Math.max(0, Math.min(MAX_QTY, maxQty));
  const qty = Math.max(1, Math.min(draft.qty, max || 1));
  const total = product.price * qty;
  const atMax = qty >= max;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" onKeyDown={onKeyDown}>
      <div
        aria-hidden
        className="absolute inset-0 bg-black/70"
        onClick={() => onClose()}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="hoja-titulo"
        className="relative flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-3xl border border-b-0 border-line bg-card shadow-2xl"
        style={{
          transform: dragY ? `translateY(${dragY}px)` : undefined,
          transition: dragging ? "none" : "transform 0.2s ease-out",
        }}
      >
        <div
          className="touch-none px-5 pb-2 pt-3"
          onTouchStart={(e) => {
            startY.current = e.touches[0].clientY;
            setDragging(true);
          }}
          onTouchMove={(e) => {
            if (startY.current === null) return;
            setDragY(Math.max(0, e.touches[0].clientY - startY.current));
          }}
          onTouchEnd={() => {
            const shouldClose = dragY > 90;
            startY.current = null;
            setDragging(false);
            setDragY(0);
            if (shouldClose) onClose();
          }}
        >
          <span aria-hidden className="mx-auto block h-1.5 w-12 rounded-full bg-line" />
          <div className="mt-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2
                id="hoja-titulo"
                className="font-display text-3xl uppercase leading-none"
              >
                {product.name}
              </h2>
              {product.description && (
                <p className="mt-1.5 text-sm text-muted">{product.description}</p>
              )}
            </div>
            <button
              type="button"
              data-autofocus
              onClick={onClose}
              aria-label="Cerrar sin guardar"
              className="-mr-2 -mt-1 flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-2xl text-muted"
            >
              ×
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
          {product.ingredients.length > 0 && (
            <fieldset className="mt-3">
              <legend className="text-sm font-semibold">Ingredientes</legend>
              <p className="mt-0.5 text-xs text-muted">Tocá lo que no querés.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {product.ingredients.map((ing) => {
                  const off = draft.removed.includes(ing);
                  return (
                    <button
                      key={ing}
                      type="button"
                      aria-pressed={off}
                      onClick={() =>
                        onChange({ ...draft, removed: toggle(draft.removed, ing) })
                      }
                      className={`min-h-12 rounded-xl border px-4 text-base transition-colors ${
                        off
                          ? "border-flag bg-flag/15 font-semibold text-[#ff7a8a]"
                          : "border-line bg-background"
                      }`}
                    >
                      {off ? `SIN ${ing}` : ing}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          {product.extras.length > 0 && (
            <fieldset className="mt-5">
              <legend className="text-sm font-semibold">Extras</legend>
              <p className="mt-0.5 text-xs text-muted">Tocá lo que querés sumar.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {product.extras.map((ex) => {
                  const on = draft.added.includes(ex);
                  return (
                    <button
                      key={ex}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        onChange({ ...draft, added: toggle(draft.added, ex) })
                      }
                      className={`min-h-12 rounded-xl border px-4 text-base transition-colors ${
                        on
                          ? "border-gold bg-gold font-semibold text-background"
                          : "border-line bg-background"
                      }`}
                    >
                      {on ? `CON ${ex}` : `+ ${ex}`}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          <div className="mt-5">
            <label htmlFor="hoja-nota" className="text-sm font-semibold">
              Aclaración para la cocina <span className="font-normal text-muted">(opcional)</span>
            </label>
            <textarea
              id="hoja-nota"
              value={draft.notes}
              maxLength={MAX_NOTES}
              rows={2}
              onChange={(e) => onChange({ ...draft, notes: e.target.value })}
              placeholder="Ej: bien cocida, sin sal"
              className="mt-2 w-full resize-none rounded-xl border border-line bg-background px-3 py-3 text-base placeholder:text-muted/70"
            />
            <p className="mt-1 text-right font-mono text-xs tabular-nums text-muted">
              {draft.notes.length}/{MAX_NOTES}
            </p>
          </div>
        </div>

        {max < MAX_QTY && (
          <p
            aria-live="polite"
            className="border-t border-line px-5 pt-2 text-sm font-semibold text-[#ff7a8a]"
          >
            {max <= 0
              ? "No quedan más."
              : editing
                ? `Podés llevar hasta ${max}.`
                : max === 1
                  ? "¡Queda 1!"
                  : `¡Quedan ${max}!`}
          </p>
        )}
        <div className="flex items-center gap-3 border-t border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div
            role="group"
            aria-label="Cantidad"
            className="flex items-center rounded-xl border border-line bg-background"
          >
            <button
              type="button"
              onClick={() => onChange({ ...draft, qty: Math.max(1, qty - 1) })}
              disabled={qty <= 1}
              aria-label="Una menos"
              className="h-12 w-12 text-2xl leading-none disabled:opacity-40"
            >
              −
            </button>
            <span
              aria-live="polite"
              className="min-w-7 text-center font-mono text-lg tabular-nums"
            >
              {qty}
            </span>
            <button
              type="button"
              onClick={() => onChange({ ...draft, qty: Math.min(max, qty + 1) })}
              disabled={atMax}
              aria-label={atMax && max < MAX_QTY ? "No quedan más" : "Una más"}
              className="h-12 w-12 text-2xl leading-none text-gold disabled:opacity-40"
            >
              +
            </button>
          </div>
          <button
            type="button"
            onClick={onConfirm}
            disabled={max <= 0}
            className="min-h-12 flex-1 disabled:opacity-40 rounded-xl bg-gold px-4 text-base font-bold text-background transition-transform active:scale-[0.98]"
          >
            {max <= 0 ? (
              "Se agotó"
            ) : (
              <>
                {editing ? "Guardar cambios" : "Agregar"} ·{" "}
                <span className="font-mono tabular-nums">{formatMoney(total)}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
