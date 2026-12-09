"use client";

import type { CartLine, CatalogItem, Category } from "@/lib/types";
import { formatMoney } from "@/lib/format";
import { hasOptions, LOW_STOCK } from "./cart-utils";

const TABS: { id: Category; label: string }[] = [
  { id: "comida", label: "Comida" },
  { id: "bebida", label: "Bebidas" },
];

type Props = {
  catalog: CatalogItem[];
  tab: Category;
  onTab: (t: Category) => void;
  cart: CartLine[];
  remainingOf: (p: CatalogItem) => number;
  onQuickAdd: (p: CatalogItem) => void;
  onQuickDec: (p: CatalogItem) => void;
  onCustomize: (p: CatalogItem) => void;
};

export function Carta({
  catalog,
  tab,
  onTab,
  cart,
  remainingOf,
  onQuickAdd,
  onQuickDec,
  onCustomize,
}: Props) {
  const items = catalog.filter((p) => p.category === tab);

  return (
    <div>
      <div
        role="tablist"
        aria-label="Categorías de la carta"
        className="sticky top-0 z-20 -mx-4 flex gap-2 border-b border-line bg-background/95 px-4 py-2 backdrop-blur"
      >
        {TABS.map((t) => {
          const active = t.id === tab;
          return (
            <button
              key={t.id}
              id={`tab-${t.id}`}
              role="tab"
              type="button"
              aria-selected={active}
              aria-controls="carta-panel"
              onClick={() => onTab(t.id)}
              className={`min-h-12 flex-1 rounded-xl border px-4 text-base font-semibold transition-colors ${
                active
                  ? "border-gold bg-gold text-background"
                  : "border-line bg-card text-foreground"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <ul
        id="carta-panel"
        role="tabpanel"
        aria-labelledby={`tab-${tab}`}
        className="mt-3 flex flex-col gap-3"
      >
        {items.length === 0 && (
          <li className="rounded-2xl border border-line bg-card p-5 text-center text-muted">
            Todavía no hay productos en esta categoría.
          </li>
        )}
        {items.map((p) => {
          const options = hasOptions(p);
          const lines = cart.filter((l) => l.productId === p.id);
          const inCart = lines.reduce((n, l) => n + l.qty, 0);
          const left = remainingOf(p);
          // Agotado: no queda nada y tampoco tiene en el carrito.
          const soldOut = !p.available || (left <= 0 && inCart === 0);
          const noMore = !soldOut && left <= 0;
          const simpleLine = !options
            ? lines.find((l) => l.removed.length === 0 && l.added.length === 0 && !l.notes)
            : undefined;

          return (
            <li
              key={p.id}
              className={`flex items-center gap-3 rounded-2xl border border-line bg-card p-4 transition-opacity ${
                soldOut ? "opacity-50" : ""
              }`}
            >
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold leading-snug">{p.name}</h3>
                {p.description && (
                  <p className="mt-0.5 line-clamp-2 text-sm leading-snug text-muted">
                    {p.description}
                  </p>
                )}
                <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-mono text-base font-semibold tabular-nums text-gold">
                    {formatMoney(p.price)}
                  </span>
                  {soldOut ? (
                    <span className="rounded-md border border-line px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-muted">
                      Agotado
                    </span>
                  ) : (
                    <>
                      {noMore ? (
                        <span className="rounded-md border border-gold/60 px-1.5 py-0.5 text-xs font-semibold text-gold">
                          Tenés los últimos
                        </span>
                      ) : (
                        left <= LOW_STOCK && (
                          <span className="rounded-md bg-flag/15 px-1.5 py-0.5 text-xs font-semibold text-[#ff7a8a]">
                            {left === 1 ? "¡Queda 1!" : `¡Quedan ${left}!`}
                          </span>
                        )
                      )}
                      {options && (
                        <span className="text-xs text-muted">Se puede personalizar</span>
                      )}
                      {inCart > 0 && options && (
                        <span className="text-xs font-semibold text-gold">
                          En tu pedido: {inCart}
                        </span>
                      )}
                    </>
                  )}
                </p>
              </div>

              {!soldOut &&
                (simpleLine ? (
                  <div
                    role="group"
                    aria-label={`Cantidad de ${p.name}`}
                    className="flex items-center rounded-xl border border-line bg-background"
                  >
                    <button
                      type="button"
                      onClick={() => onQuickDec(p)}
                      aria-label={`Quitar una unidad de ${p.name}`}
                      className="h-12 w-12 text-2xl leading-none"
                    >
                      −
                    </button>
                    <span
                      aria-live="polite"
                      className="min-w-6 text-center font-mono text-base tabular-nums"
                    >
                      {simpleLine.qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => onQuickAdd(p)}
                      aria-disabled={noMore}
                      aria-label={
                        noMore
                          ? `No quedan más ${p.name}`
                          : `Agregar una unidad de ${p.name}`
                      }
                      className={`h-12 w-12 text-2xl leading-none text-gold ${noMore ? "opacity-40" : ""}`}
                    >
                      +
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => (options && !noMore ? onCustomize(p) : onQuickAdd(p))}
                    aria-label={
                      options
                        ? `Personalizar y agregar ${p.name}`
                        : `Agregar ${p.name}`
                    }
                    aria-haspopup={options ? "dialog" : undefined}
                    aria-disabled={noMore}
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gold text-3xl font-bold leading-none text-background transition-transform active:scale-95 ${
                      noMore ? "opacity-40" : ""
                    }`}
                  >
                    +
                  </button>
                ))}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
