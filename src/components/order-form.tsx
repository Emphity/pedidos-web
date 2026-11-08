"use client";

import { useMemo, useState, useTransition } from "react";
import { placeOrderAction, type ActionResult } from "@/app/actions";
import { PAYMENT_METHODS, TABLE_NUMBERS, TABLE_SECTIONS } from "@/lib/config";
import { formatMoney, lineLabel } from "@/lib/format";
import type { CatalogItem, CartLine } from "@/lib/types";

type Prefill = {
  customer: string;
  tableSection: string;
  tableNumber: string;
};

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
  prefill,
  onPlaced,
  showDeliveredNote = false,
}: {
  catalog: CatalogItem[];
  prefill?: Prefill;
  onPlaced?: (code: string) => void;
  showDeliveredNote?: boolean;
}) {
  const [step, setStep] = useState(1);
  const [customer, setCustomer] = useState(prefill?.customer ?? "");
  const [tableSection, setTableSection] = useState(
    prefill?.tableSection ?? TABLE_SECTIONS[0],
  );
  const [tableNumber, setTableNumber] = useState(prefill?.tableNumber ?? "");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [payment, setPayment] = useState<"efectivo" | "transferencia">(
    "efectivo",
  );
  const [openProductId, setOpenProductId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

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

  function submit() {
    setError(null);
    startTransition(async () => {
      const result: ActionResult = await placeOrderAction({
        customer,
        tableSection,
        tableNumber,
        payment,
        lines: cart,
      });
      if (result.ok) {
        setCart([]);
        setStep(1);
        onPlaced?.(result.code);
      } else {
        setError(result.error);
      }
    });
  }

  const datosValidos =
    customer.trim().length > 0 && tableNumber.trim().length > 0;

  return (
    <div className="flex flex-col gap-4">
      <ol className="flex items-center gap-2 text-xs font-medium text-muted">
        {[1, 2, 3].map((n) => (
          <li key={n} className="flex items-center gap-2 flex-1">
            <button
              type="button"
              onClick={() => datosValidos || n === 1 ? setStep(n) : undefined}
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                step >= n
                  ? "bg-brand text-white"
                  : "bg-line text-muted"
              }`}
              aria-current={step === n}
            >
              {n}
            </button>
            <span
              className={`${step === n ? "text-ink" : ""} truncate`}
            >
              {n === 1 ? "Tus datos" : n === 2 ? "La carta" : "Pago y confirmar"}
            </span>
          </li>
        ))}
      </ol>

      {step === 1 && (
        <section className="flex flex-col gap-3 rounded-xl border border-line bg-card p-4">
          <p className="text-sm text-muted">
            Así el mozo sabe donde dejar el pedido.
          </p>
          <label className="text-sm font-medium text-ink">
            Nombre
            <input
              type="text"
              value={customer}
              onChange={(e) => setCustomer(e.target.value)}
              placeholder="Ej.: Martina"
              maxLength={60}
              className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-base outline-none focus:border-brand"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm font-medium text-ink">
              Sección
              <select
                value={tableSection}
                onChange={(e) => setTableSection(e.target.value)}
                className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-base outline-none focus:border-brand"
              >
                {TABLE_SECTIONS.map((section) => (
                  <option key={section} value={section}>
                    {section}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium text-ink">
              Mesa
              <select
                value={tableNumber}
                onChange={(e) => setTableNumber(e.target.value)}
                className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-base outline-none focus:border-brand"
              >
                <option value="" disabled>
                  Nro.
                </option>
                {TABLE_NUMBERS.map((number) => (
                  <option key={number} value={number}>
                    {number}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button
            type="button"
            disabled={!datosValidos}
            onClick={() => setStep(2)}
            className="rounded-lg bg-brand px-4 py-3 text-base font-semibold text-white disabled:opacity-40"
          >
            Ir a la carta
          </button>
        </section>
      )}

      {step === 2 && (
        <>
          <section className="flex flex-col gap-3">
            {catalog.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                open={openProductId === product.id}
                onToggle={() =>
                  setOpenProductId((open) => (open === product.id ? null : product.id))
                }
                onAdd={(qty, options) => {
                  setCart((current) =>
                    addToCart(current, product.id, qty, options, product.stock),
                  );
                }}
              />
            ))}
          </section>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="rounded-lg border border-line bg-card px-4 py-3 text-sm font-medium"
            >
              Atrás
            </button>
            <button
              type="button"
              disabled={cart.length === 0}
              onClick={() => setStep(3)}
              className="flex-1 rounded-lg bg-brand px-4 py-3 text-base font-semibold text-white disabled:opacity-40"
            >
              Ver pedido{total > 0 ? ` · ${formatMoney(total)}` : ""}
            </button>
          </div>
        </>
      )}

      {step === 3 && (
        <section className="flex flex-col gap-3 rounded-xl border border-line bg-card p-4">
          <h2 className="font-semibold text-ink">Tu pedido</h2>
          <ul className="flex flex-col gap-2 text-sm">
            {cart.map((line) => {
              const product = catalogById.get(line.productId)!;
              return (
                <li
                  key={lineKey(line)}
                  className="flex items-start justify-between gap-2 rounded-lg bg-soft p-2"
                >
                  <div>
                    <p className="font-medium text-ink">
                      {lineLabel(product.name, line.qty, line.options)}
                    </p>
                    <p className="text-muted">
                      {formatMoney(product.price)} c/u
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-semibold text-ink">
                      {formatMoney(product.price * line.qty)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setCart((current) =>
                          current.filter((l) => lineKey(l) !== lineKey(line)),
                        )
                      }
                      className="text-xs font-medium text-flag underline"
                    >
                      Quitar
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="flex items-center justify-between border-t border-line pt-2 font-semibold text-ink">
            Total a pagar al retirar
            <span>{formatMoney(total)}</span>
          </p>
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
          {showDeliveredNote && (
            <p className="text-xs text-muted">
              El pago se hace retirando el pedido: el mozo cobra al entregarlo.
              Con código en mano buscás tu pedido en la mesa del retiro.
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
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="rounded-lg border border-line bg-card px-4 py-3 text-sm font-medium"
            >
              Atrás
            </button>
            <button
              type="button"
              disabled={pending || cart.length === 0}
              onClick={submit}
              className="flex-1 rounded-lg bg-brand px-4 py-3 text-base font-semibold text-white disabled:opacity-40"
            >
              {pending ? "Confirmando..." : `Confirmar pedido · ${formatMoney(total)}`}
            </button>
          </div>
        </section>
      )}
    </div>
  );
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
          {formatMoney(product.price)}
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
                    onToggle();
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
