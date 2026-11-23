"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  cancelOrderAction,
  confirmPaymentAction,
  lookupOrderAction,
  type ActionResult,
  type OrderLookupResult,
} from "@/app/actions";
import { formatMoney } from "@/lib/format";
import type { PanelOrder } from "@/lib/types";

const METHODS = [
  { id: "efectivo", label: "Efectivo" },
  { id: "transferencia", label: "Transferencia" },
] as const;

type MethodId = (typeof METHODS)[number]["id"];

const CODE_PATTERN = /^[A-Z0-9]{4}$/;

// Resultado de la última búsqueda, guardado junto al código que la originó:
// si el código actual es otro, el resultado quedó viejo y se ignora.
type SearchState =
  | { phase: "idle" }
  | { phase: "done"; code: string; tick: number; result: OrderLookupResult };

function normalizeCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function PaymentsPanel({ unpaid }: { unpaid: PanelOrder[] }) {
  const [method, setMethod] = useState<MethodId>("efectivo");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState<SearchState>({ phase: "idle" });
  const [retryTick, setRetryTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pendingAction, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  const code = normalizeCode(query);
  const codeComplete = CODE_PATTERN.test(code);

  // Busca automáticamente al completarse el código, y de nuevo con Enter
  // (por ejemplo, si el pedido aparece después de un "no encontrado").
  useEffect(() => {
    if (!codeComplete) return;
    let cancelled = false;
    lookupOrderAction(code).then((result) => {
      if (cancelled) return;
      setSearch({ phase: "done", code, tick: retryTick, result });
    });
    return () => {
      cancelled = true;
    };
  }, [code, codeComplete, retryTick]);

  function runAction(
    action: () => Promise<ActionResult>,
    orderCode: string,
    successMessage: string,
  ) {
    setError(null);
    setSuccess(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        setQuery("");
        setSearch({ phase: "idle" });
        setSuccess(successMessage);
        inputRef.current?.focus();
      } else {
        setError(result.error);
      }
    });
  }

  function onQueryChange(value: string) {
    setQuery(normalizeCode(value));
    setSearch({ phase: "idle" });
    setSuccess(null);
    setError(null);
  }

  // Resultado vigente: mismo código y misma corrida que lo que hay en pantalla.
  const searchResult =
    codeComplete &&
    search.phase === "done" &&
    search.code === code &&
    search.tick === retryTick
      ? search.result
      : null;
  const lookingUp = codeComplete && searchResult === null;
  const searchError =
    searchResult?.status === "error" ? searchResult.error : null;

  const cardOrder =
    searchResult?.status === "pendiente" &&
    searchResult.order.payment === method
      ? searchResult.order
      : null;

  // Mensaje de estado del código actual (sin tarjeta). Null = nada que decir.
  let statusMessage: string | null = null;
  if (success) {
    statusMessage = success;
  } else if (!codeComplete) {
    statusMessage = "Escribí el código de 4 caracteres del pedido a cobrar.";
  } else if (searchResult && searchResult.status !== "error") {
    if (searchResult.status === "pendiente") {
      if (searchResult.order.payment !== method) {
        const other = METHODS.find((m) => m.id === searchResult.order.payment);
        statusMessage = `El pedido ${searchResult.order.code} corresponde a ${other?.label ?? searchResult.order.payment}. Cambiá a esa pestaña para cobrarlo.`;
      }
      // Mismo medio: la tarjeta habla por sí sola.
    } else if (searchResult.status === "pagado") {
      statusMessage = `El pago del pedido ${code} ya fue confirmado.`;
    } else if (searchResult.status === "cancelado") {
      statusMessage = `El pedido ${code} fue cancelado.`;
    } else {
      statusMessage = `No se encontró ningún pedido con el código ${code}.`;
    }
  }

  return (
    <section>
      <div className="mb-3 flex flex-wrap gap-1 rounded-xl border border-line bg-card p-1">
        {METHODS.map((m) => {
          const count = unpaid.filter((order) => order.payment === m.id).length;
          const active = m.id === method;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setMethod(m.id)}
              aria-current={active ? "true" : undefined}
              className={
                active
                  ? "flex-1 rounded-lg bg-navy px-3 py-1.5 text-center text-sm font-bold text-gold"
                  : "flex-1 rounded-lg px-3 py-1.5 text-center text-sm font-semibold text-muted transition-colors hover:text-foreground"
              }
            >
              {m.label} ({count})
            </button>
          );
        })}
      </div>

      {unpaid.length === 0 && (
        <p className="mb-3 text-sm text-muted">
          No hay pedidos esperando el pago.{" "}
          <Link
            href="/mozo"
            className="font-semibold text-brand underline-offset-4 hover:underline"
          >
            Ir al panel
          </Link>
        </p>
      )}

      <search aria-label="Buscar pedido por código">
        <label
          htmlFor="codigo-pedido"
          className="block text-sm font-semibold text-muted"
        >
          Código del pedido
        </label>
        <p id="codigo-ayuda" className="mb-1 text-xs text-muted">
          4 caracteres; se busca automáticamente.
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (codeComplete) setRetryTick((tick) => tick + 1);
          }}
        >
          <input
            ref={inputRef}
            id="codigo-pedido"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            maxLength={4}
            placeholder="ABCD"
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            aria-describedby="codigo-ayuda"
            className="w-full rounded-lg border border-line bg-soft px-4 py-3 text-center font-mono text-2xl font-bold uppercase tracking-[0.3em] text-ink placeholder:text-muted/40 focus:border-brand"
          />
        </form>
      </search>

      {lookingUp && (
        <p className="mt-3 text-sm text-muted" aria-hidden="true">
          Buscando {code}…
        </p>
      )}

      <div role="status" aria-live="polite">
        {statusMessage && (
          <p className="mt-3 rounded-lg border border-line bg-card px-3 py-2 text-sm text-muted">
            {statusMessage}
          </p>
        )}
      </div>

      {(error ?? searchError) && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-flag/30 bg-flag/10 px-3 py-2 text-sm font-medium text-flag"
        >
          {error ?? searchError}
        </p>
      )}

      {cardOrder && (
        <div className="mt-4 flex justify-center">
          <UnpaidCard
            order={cardOrder}
            disabled={pendingAction}
            onConfirmPayment={() =>
              runAction(
                () => confirmPaymentAction(cardOrder.id),
                cardOrder.code,
                `Pago de ${cardOrder.code} confirmado.`,
              )
            }
            onCancel={() =>
              runAction(
                () => cancelOrderAction(cardOrder.id),
                cardOrder.code,
                `Pedido ${cardOrder.code} cancelado.`,
              )
            }
          />
        </div>
      )}
    </section>
  );
}

function UnpaidCard({
  order,
  disabled,
  onConfirmPayment,
  onCancel,
}: {
  order: PanelOrder;
  disabled: boolean;
  onConfirmPayment: () => void;
  onCancel: () => void;
}) {
  function confirmPayment() {
    if (
      window.confirm(
        `Pedido ${order.code}\n\n¿Confirmar pago de ${formatMoney(order.totalOrdered)} (${order.payment})?`,
      )
    ) {
      onConfirmPayment();
    }
  }

  function confirmCancel() {
    if (
      window.confirm(
        `Pedido ${order.code}\n\nSe reintegra al stock lo que no se entregó.\n¿Cancelar el pedido?`,
      )
    ) {
      onCancel();
    }
  }

  return (
    <article className="w-full max-w-[350px] rounded-xl border border-line bg-card p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <span className="rounded-lg bg-navy px-2 py-1 font-mono text-lg font-bold tracking-widest text-gold">
          {order.code}
        </span>
        <h3 className="text-lg font-bold text-ink">
          Total: {formatMoney(order.totalOrdered)}
        </h3>
      </header>
      <footer className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
        <button
          type="button"
          disabled={disabled}
          onClick={confirmPayment}
          className="rounded-lg bg-gold px-4 py-2 text-sm font-bold text-navy disabled:opacity-40"
        >
          Confirmar pago
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={confirmCancel}
          className="ml-auto rounded-lg border border-flag/40 px-4 py-2 text-sm font-semibold text-flag disabled:opacity-40"
        >
          Cancelar
        </button>
      </footer>
    </article>
  );
}
