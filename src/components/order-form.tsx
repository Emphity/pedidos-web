"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { placeOrderAction, type ActionResult } from "@/app/actions";
import { PAYMENT_METHODS } from "@/lib/config";
import { formatMoney, lineLabel } from "@/lib/format";
import type { CatalogItem, CartLine } from "@/lib/types";

const MAX_QTY = 20;

function lineKey(line: CartLine): string {
  const options = Object.keys(line.options)
    .sort()
    .map((k) => `${k}:${line.options[k] ? 1 : 0}`)
    .join(",");
  return `${line.productId}#${options}`;
}

function addToCart(
  current: CartLine[],
  productId: number,
  qty: number,
  options: Record<string, boolean>,
  stock: number,
): CartLine[] {
  const candidate: CartLine = { productId, qty, options };
  const candidateKey = lineKey(candidate);
  const existing = current.find((l) => lineKey(l) === candidateKey);
  if (!existing) return [...current, candidate];
  const mergedQty = Math.min(existing.qty + qty, MAX_QTY, stock);
  if (stock < mergedQty) return current;
  return current.map((line) =>
    line === existing ? { ...line, qty: mergedQty } : line,
  );
}

export function OrderForm({
  catalog,
  onPlaced,
  showDeliveredNote = false,
}: {
  catalog: CatalogItem[];
  onPlaced?: (code: string, payment: "efectivo" | "transferencia") => void;
  showDeliveredNote?: boolean;
}) {
  const [payOpen, setPayOpen] = useState(false);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [payment, setPayment] = useState<"efectivo" | "transferencia">(
    "efectivo",
  );
  const [openProductId, setOpenProductId] = useState<number | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  function showToast(message: string) {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2500);
  }

  const catalogById = useMemo(
    () => new Map(catalog.map((p) => [p.id, p])),
    [catalog],
  );
  const total = useMemo(
    () =>
      cart.reduce((sum, line) => {
        const price = catalogById.get(line.productId)?.price ?? 0;
        return sum + price * line.qty;
      }, 0),
    [cart, catalogById],
  );

  function updateLineQty(key: string, delta: number) {
    setCart((current) => {
      const line = current.find((l) => lineKey(l) === key);
      if (!line) return current;
      const stock = catalogById.get(line.productId)?.stock ?? 0;
      const nextQty = Math.min(Math.max(0, line.qty + delta), MAX_QTY, stock);
      if (nextQty === line.qty) return current;
      if (nextQty === 0) {
        return current.filter((l) => lineKey(l) !== key);
      }
      return current.map((l) =>
        lineKey(l) === key ? { ...l, qty: nextQty } : l,
      );
    });
  }

  function submit() {
    setError(null);
    startTransition(async () => {
      const result: ActionResult = await placeOrderAction({
        payment,
        lines: cart,
      });
      if (result.ok) {
        setCart([]);
        setPayOpen(false);
        setCartOpen(false);
        onPlaced?.(result.code, payment);
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <CatalogSection
        title="Comidas"
        items={catalog.filter((p) => p.category === "comida")}
        openProductId={openProductId}
        setOpenProductId={setOpenProductId}
        onAdd={(product, qty, options) => {
          setCart((current) =>
            addToCart(current, product.id, qty, options, product.stock),
          );
          showToast(
            qty > 1
              ? `Agregaste ${qty} × ${product.name}`
              : `Agregaste ${product.name}`,
          );
        }}
      />
      <CatalogSection
        title="Bebidas"
        items={catalog.filter((p) => p.category === "bebida")}
        openProductId={openProductId}
        setOpenProductId={setOpenProductId}
        onAdd={(product, qty, options) => {
          setCart((current) =>
            addToCart(current, product.id, qty, options, product.stock),
          );
          showToast(
            qty > 1
              ? `Agregaste ${qty} × ${product.name}`
              : `Agregaste ${product.name}`,
          );
        }}
      />

      <button
        type="button"
        disabled={cart.length === 0}
        onClick={() => setCartOpen(true)}
        className="fixed right-4 bottom-4 z-40 rounded-full bg-brand px-5 py-3 text-base font-semibold text-white shadow-lg disabled:opacity-40"
      >
        Ver pedido{total > 0 ? ` · ${formatMoney(total)}` : ""}
      </button>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="animate-toast-in fixed bottom-20 left-1/2 z-40 flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full bg-navy px-4 py-2 text-sm font-semibold text-white shadow-lg"
        >
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gold text-[11px] font-bold text-navy">
            ✓
          </span>
          <span className="min-w-0 truncate">{toast}</span>
        </div>
      )}

      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <button
            type="button"
            aria-label="Cerrar panel"
            onClick={() => setCartOpen(false)}
            className="absolute inset-0 bg-navy/40"
          />
          <aside
            role="dialog"
            aria-label="Tu pedido"
            className="relative flex h-full w-full max-w-sm flex-col gap-3 overflow-y-auto bg-card p-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-ink">Tu pedido</h2>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                aria-label="Cerrar"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-soft font-semibold text-muted"
              >
                ✕
              </button>
            </div>
            {cart.length === 0 ? (
              <p className="text-sm text-muted">
                Todavía no agregaste nada. Elegí productos de la carta y van a
                aparecer acá.
              </p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {cart.map((line) => {
                  const product = catalogById.get(line.productId)!;
                  return (
                    <li
                      key={lineKey(line)}
                      className="flex items-start justify-between gap-2 rounded-lg bg-soft p-2"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-ink">
                          {lineLabel(product.name, line.qty, line.options)}
                        </p>
                        <p className="text-muted">
                          {product.price === 0
                            ? "Sin costo"
                            : `${formatMoney(product.price)} c/u`}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="font-semibold text-ink">
                          {formatMoney(product.price * line.qty)}
                        </span>
                        <div className="flex items-center gap-1 rounded-lg border border-line">
                          <button
                            type="button"
                            onClick={() => updateLineQty(lineKey(line), -1)}
                            className="h-7 w-7 rounded-md text-base font-semibold text-ink hover:bg-soft"
                            aria-label={`Quitar una unidad de ${product.name}`}
                          >
                            −
                          </button>
                          <span
                            className="w-5 text-center text-sm font-semibold text-ink"
                            aria-label={`Cantidad de ${product.name}`}
                          >
                            {line.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateLineQty(lineKey(line), 1)}
                            disabled={
                              line.qty >=
                              Math.min(MAX_QTY, product.stock)
                            }
                            className="h-7 w-7 rounded-md text-base font-semibold text-ink hover:bg-soft disabled:opacity-40"
                            aria-label={`Agregar una unidad más de ${product.name}`}
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-auto flex items-center justify-between border-t border-line pt-2 font-semibold text-ink">
              Total a pagar
              <span>{formatMoney(total)}</span>
            </p>
            {!payOpen && (
              <button
                type="button"
                disabled={cart.length === 0}
                onClick={() => setPayOpen(true)}
                className="rounded-lg bg-brand px-4 py-3 text-base font-semibold text-white disabled:opacity-40"
              >
                Elegir método de pago
              </button>
            )}
            {payOpen && (
              <>
                <fieldset className="flex flex-col gap-2">
                  <legend className="text-sm font-medium text-ink">
                    Cómo vas a pagar
                  </legend>
                  <div className="grid grid-cols-2 gap-2">
                    {PAYMENT_METHODS.map((method) => (
                      <label
                        key={method.value}
                        className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                          payment === method.value
                            ? "border-brand bg-brand/10 font-semibold"
                            : "border-line"
                        }`}
                      >
                        <input
                          type="radio"
                          name="payment"
                          value={method.value}
                          checked={payment === method.value}
                          onChange={() => setPayment(method.value)}
                          className="accent-brand"
                        />
                        {method.label}
                      </label>
                    ))}
                  </div>
                </fieldset>
                {payment === "transferencia" ? (
                  <div className="flex flex-col gap-1 rounded-lg border border-line bg-soft p-3 text-sm">
                    <p className="font-medium text-ink">
                      Transferí {formatMoney(total)} a:
                    </p>
                    <p>
                      Alias: <span className="font-mono font-semibold">[ALIAS]</span>
                    </p>
                    <p>
                      WhatsApp: <span className="font-mono font-semibold">[TELÉFONO]</span>
                    </p>
                    <p className="text-xs text-muted">
                      Mandá el comprobante por ese WhatsApp junto con el código
                      de pedido para confirmar el pago.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-muted">
                    Pagá en el mostrador para confirmar la orden.
                  </p>
                )}
                {showDeliveredNote && (
                  <p className="text-xs text-muted">
                    Al confirmar te queda un código: con ese código retirás el
                    pedido cuando esté listo. Las bebidas se pueden retirar
                    cuando quieras.
                  </p>
                )}
                {error && (
                  <p
                    role="alert"
                    className="rounded-lg border border-flag/30 bg-flag/10 px-3 py-2 text-sm font-medium text-flag"
                  >
                    {error}
                  </p>
                )}
                <button
                  type="button"
                  disabled={pending || cart.length === 0}
                  onClick={submit}
                  className="rounded-lg bg-brand px-4 py-3 text-base font-semibold text-white disabled:opacity-40"
                >
                  {pending
                    ? "Confirmando..."
                    : `Confirmar pedido · ${formatMoney(total)}`}
                </button>
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

function CatalogSection({
  title,
  items,
  openProductId,
  setOpenProductId,
  onAdd,
}: {
  title: string;
  items: CatalogItem[];
  openProductId: number | null;
  setOpenProductId: (id: number | null) => void;
  onAdd: (
    product: CatalogItem,
    qty: number,
    options: Record<string, boolean>,
  ) => void;
}) {
  if (items.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-bold uppercase tracking-widest text-muted">
        {title}
      </h2>
      {items.map((product) => (
        <ProductCard
          key={product.id}
          product={product}
          open={openProductId === product.id}
          onToggle={() =>
            setOpenProductId(openProductId === product.id ? null : product.id)
          }
          onAdd={(qty, options) => onAdd(product, qty, options)}
        />
      ))}
    </section>
  );
}

function priceLabel(price: number): string {
  return price === 0 ? "Sin costo" : formatMoney(price);
}

function ProductCard({
  product,
  open,
  onToggle,
  onAdd,
}: {
  product: CatalogItem;
  open: boolean;
  onToggle: () => void;
  onAdd: (qty: number, options: Record<string, boolean>) => void;
}) {
  const soldOut = !product.available || product.stock <= 0;
  const [qty, setQty] = useState(1);
  const [options, setOptions] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(product.toppings.map((t) => [t, true])),
  );

  const max = Math.min(MAX_QTY, product.stock);

  return (
    <article
      className={`rounded-xl border border-line bg-card p-4 ${
        soldOut ? "border-line opacity-60" : "border-line"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-ink">
            {product.name}
            {soldOut && (
              <span className="ml-2 rounded bg-flag px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                Agotado
              </span>
            )}
          </h3>
          <p className="text-sm text-muted">{product.description}</p>
        </div>
        <span className="shrink-0 font-semibold text-ink">
          {priceLabel(product.price)}
        </span>
      </div>

      {soldOut ? null : (
        <>
          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onToggle}
              className="rounded-lg bg-gold px-3 py-1.5 text-sm font-semibold text-navy"
            >
              {open ? "Cerrar" : "Elegir"}
            </button>
            <span className="text-xs text-muted">
              {product.stock < 8 ? `Quedan ${product.stock}` : "Hay stock"}
            </span>
          </div>

          {open && (
            <div className="mt-3 flex flex-col gap-3 border-t border-line pt-3">
              {product.toppings.length > 0 &&
                product.toppings.map((topping) => (
                  <div
                    key={topping}
                    className="flex items-center justify-between text-sm"
                  >
                    <span className="capitalize text-muted">{topping}</span>
                    <div className="flex overflow-hidden rounded-lg border border-line">
                      {[false, true].map((wanted) => (
                        <button
                          key={String(wanted)}
                          type="button"
                          onClick={() =>
                            setOptions((current) => ({
                              ...current,
                              [topping]: wanted,
                            }))
                          }
                          className={`px-3 py-1 text-xs font-semibold ${
                            options[topping] === wanted
                              ? "bg-brand text-white"
                              : "bg-soft text-muted"
                          }`}
                        >
                          {wanted ? "Con" : "Sin"}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    className="h-9 w-9 rounded-lg border border-line text-lg font-semibold"
                    aria-label="Quitar uno"
                  >
                    −
                  </button>
                  <span className="w-8 text-center text-lg font-semibold">
                    {qty}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.min(max, q + 1))}
                    className="h-9 w-9 rounded-lg border border-line text-lg font-semibold"
                    aria-label="Sumar uno"
                  >
                    +
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onAdd(qty, options);
                    setQty(1);
                  }}
                  className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white"
                >
                  Agregar al pedido
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </article>
  );
}
