"use client";

import { useEffect } from "react";
import type { CheckoutDraft, PaymentMethod } from "@/lib/types";
import { formatMoney } from "@/lib/format";
import { PAYMENT_INFO, paymentInfoIncomplete } from "./pago-info";

type Props = {
  draft: CheckoutDraft;
  onChange: (d: CheckoutDraft) => void;
  total: number;
  count: number;
  pending: boolean;
  error: string | null;
  onSubmit: () => void;
};

const OPTIONS: { id: PaymentMethod; label: string }[] = [
  { id: "efectivo", label: "Efectivo" },
  { id: "transferencia", label: "Transferencia" },
];

const inputCls =
  "mt-1.5 min-h-12 w-full rounded-xl border border-line bg-background px-3 text-base placeholder:text-muted/70";

function CopyRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <div className="min-w-0">
        <p className="text-xs text-muted">{label}</p>
        <p className="break-all font-mono text-sm tabular-nums">{value}</p>
      </div>
      {!value.includes("COMPLETAR") && (
        <button
          type="button"
          onClick={() => navigator.clipboard?.writeText(value).catch(() => {})}
          className="min-h-12 shrink-0 rounded-xl px-3 text-sm font-semibold text-gold"
        >
          Copiar
        </button>
      )}
    </div>
  );
}

export function Checkout({ draft, onChange, total, count, pending, error, onSubmit }: Props) {
  // Sin datos de cuenta cargados no se puede transferir: se fuerza efectivo al
  // renderizar (el borrador guardado no se toca).
  const transferDisabled = paymentInfoIncomplete();
  const payment: PaymentMethod = transferDisabled ? "efectivo" : draft.payment;
  const isTransfer = payment === "transferencia";

  // pedir-app envía draft.payment tal cual: si quedó "transferencia" guardado,
  // lo alineamos con lo que se ve (solo cambia ese campo del borrador).
  useEffect(() => {
    if (transferDisabled && draft.payment !== "efectivo") {
      onChange({ ...draft, payment: "efectivo" });
    }
  });
  const missingName = draft.customerName.trim().length === 0;
  const missingHolder = isTransfer && draft.transferName.trim().length === 0;
  const blocked = missingName || missingHolder;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!blocked && !pending) onSubmit();
      }}
      noValidate
    >
      <h2 className="font-display text-3xl uppercase leading-none">Tus datos</h2>
      <p className="mt-1 text-sm text-muted">
        {count} {count === 1 ? "producto" : "productos"} ·{" "}
        <span className="font-mono tabular-nums">{formatMoney(total)}</span>
      </p>

      <div className="mt-5">
        <label htmlFor="co-nombre" className="text-sm font-semibold">
          Tu nombre <span className="font-normal text-muted">(para llamarte)</span>
        </label>
        <input
          id="co-nombre"
          type="text"
          autoComplete="given-name"
          maxLength={60}
          value={draft.customerName}
          onChange={(e) => onChange({ ...draft, customerName: e.target.value })}
          className={inputCls}
          placeholder="Ej: Martina"
        />
      </div>

      <div className="mt-4">
        <label htmlFor="co-mesa" className="text-sm font-semibold">
          Mesa <span className="font-normal text-muted">(opcional)</span>
        </label>
        <input
          id="co-mesa"
          type="text"
          inputMode="text"
          autoComplete="off"
          maxLength={20}
          value={draft.tableLabel}
          onChange={(e) => onChange({ ...draft, tableLabel: e.target.value })}
          className={inputCls}
          placeholder="Ej: 5"
        />
      </div>

      <fieldset className="mt-5">
        <legend className="text-sm font-semibold">Cómo pagás</legend>
        <div className="mt-1.5 grid grid-cols-2 gap-2">
          {OPTIONS.map((o) => {
            const active = payment === o.id;
            const off = o.id === "transferencia" && transferDisabled;
            return (
              <label
                key={o.id}
                className={`flex min-h-12 items-center justify-center rounded-xl border px-3 text-base font-semibold transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-gold ${
                  off ? "cursor-not-allowed opacity-50" : "cursor-pointer"
                } ${
                  active
                    ? "border-gold bg-gold text-background"
                    : "border-line bg-card"
                }`}
              >
                <input
                  type="radio"
                  name="pago"
                  value={o.id}
                  checked={active}
                  disabled={off}
                  onChange={() => onChange({ ...draft, payment: o.id })}
                  className="sr-only"
                />
                {o.label}
              </label>
            );
          })}
        </div>
        {transferDisabled && (
          <p className="mt-2 text-sm text-muted">
            Por ahora solo efectivo: pagás en la mesa de finanzas.
          </p>
        )}
      </fieldset>

      {isTransfer ? (
        <div className="mt-4 rounded-2xl border border-line bg-card p-4">
          <p className="text-sm font-semibold">Transferí {formatMoney(total)} a:</p>
          <div className="mt-1 divide-y divide-line">
            <CopyRow label="Alias" value={PAYMENT_INFO.alias} />
            <CopyRow label="CBU" value={PAYMENT_INFO.cbu} />
            <CopyRow label="Titular de la cuenta" value={PAYMENT_INFO.titular} />
            <CopyRow label="Banco" value={PAYMENT_INFO.banco} />
          </div>
          <div className="mt-3">
            <label htmlFor="co-titular" className="text-sm font-semibold">
              Nombre del titular que transfiere
            </label>
            <input
              id="co-titular"
              type="text"
              autoComplete="name"
              maxLength={80}
              value={draft.transferName}
              onChange={(e) => onChange({ ...draft, transferName: e.target.value })}
              className={inputCls}
              placeholder="Como figura en tu banco"
              aria-describedby="co-titular-ayuda"
            />
            <p id="co-titular-ayuda" className="mt-1 text-xs text-muted">
              Finanzas lo usa para encontrar tu transferencia.
            </p>
          </div>
        </div>
      ) : (
        <p className="mt-4 rounded-2xl border border-line bg-card p-4 text-sm">
          Pagás en la mesa de finanzas. Tu pedido pasa a cocina cuando te cobren.
        </p>
      )}

      <button
        type="submit"
        disabled={blocked || pending}
        aria-describedby={error ? "co-error" : undefined}
        className="mt-6 min-h-14 w-full rounded-xl bg-gold px-4 text-lg font-bold text-background transition-opacity disabled:opacity-50"
      >
        {pending ? "Enviando…" : `Enviar pedido · ${formatMoney(total)}`}
      </button>
      <div aria-live="polite" className="min-h-6">
        {blocked && !pending && (
          <p className="mt-2 text-sm text-muted">
            {missingName
              ? "Poné tu nombre para que te podamos llamar."
              : "Falta el nombre del titular que transfiere."}
          </p>
        )}
        {error && (
          <p id="co-error" role="alert" className="mt-2 text-sm font-semibold text-[#ff7a8a]">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}
