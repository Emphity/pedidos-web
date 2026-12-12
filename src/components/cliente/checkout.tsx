"use client";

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
  const payment: PaymentMethod = draft.payment;
  const isTransfer = payment === "transferencia";
  const infoIncomplete = paymentInfoIncomplete();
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
            return (
              <label
                key={o.id}
                className={`flex min-h-12 cursor-pointer items-center justify-center rounded-xl border px-3 text-base font-semibold transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-gold ${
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
                  onChange={() => onChange({ ...draft, payment: o.id })}
                  className="sr-only"
                />
                {o.label}
              </label>
            );
          })}
        </div>
      </fieldset>

      {isTransfer ? (
        <div className="mt-4 rounded-2xl border-2 border-gold bg-card p-4">
          {infoIncomplete ? (
            <p className="text-base font-semibold">
              Pedí el alias para transferir en la mesa del buffet. Después escribí acá el
              nombre de quien transfiere para que podamos encontrar tu pago.
            </p>
          ) : (
            <>
              <p className="text-sm font-semibold uppercase tracking-wide text-gold">
                1 · Transferí {formatMoney(total)} a este alias
              </p>
              <div className="mt-2 rounded-xl bg-gold p-4 text-center text-background">
                <p className="text-xs font-bold uppercase tracking-widest">Alias</p>
                <p className="mt-1 break-all font-display text-4xl leading-tight">
                  {PAYMENT_INFO.alias}
                </p>
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(PAYMENT_INFO.alias).catch(() => {})}
                  className="mt-3 min-h-12 w-full rounded-xl bg-background px-4 text-base font-bold text-gold"
                >
                  Copiar alias
                </button>
              </div>
              <div className="mt-2 divide-y divide-line">
                <CopyRow label="CVU" value={PAYMENT_INFO.cvu} />
                <CopyRow label="A nombre de" value={PAYMENT_INFO.titular} />
                <CopyRow label="Cuenta" value={PAYMENT_INFO.banco} />
              </div>
            </>
          )}
          <div className="mt-4">
            <label htmlFor="co-titular" className="text-sm font-semibold uppercase tracking-wide text-gold">
              2 · Nombre de la cuenta que transfiere
            </label>
            <input
              id="co-titular"
              type="text"
              autoComplete="name"
              maxLength={80}
              value={draft.transferName}
              onChange={(e) => onChange({ ...draft, transferName: e.target.value })}
              className={inputCls}
              placeholder="Como figura en tu banco o billetera"
              aria-describedby="co-titular-ayuda"
            />
            <p id="co-titular-ayuda" className="mt-1 text-xs text-muted">
              Con este nombre buscamos tu transferencia. Si no coincide, el pedido no pasa a cocina.
            </p>
          </div>
        </div>
      ) : (
        <div
          role="alert"
          className="mt-4 rounded-2xl border-4 border-flag bg-flag/15 p-5 text-center"
        >
          <p className="text-4xl" aria-hidden="true">💵</p>
          <p className="mt-2 font-display text-3xl uppercase leading-tight text-gold">
            Pagás en efectivo en la mesa del buffet
          </p>
          <p className="mt-3 text-lg font-semibold">
            Cuando envíes el pedido, andá a la mesa del buffet a pagar{" "}
            <span className="font-mono tabular-nums">{formatMoney(total)}</span>.
          </p>
          <p className="mt-3 rounded-xl bg-flag px-3 py-2 text-base font-bold uppercase text-white">
            Si no pagás, tu pedido no se prepara
          </p>
        </div>
      )}

      <button
        type="submit"
        disabled={blocked || pending}
        aria-describedby={error ? "co-error" : undefined}
        className="mt-6 min-h-14 w-full rounded-xl bg-gold px-4 text-lg font-bold text-background transition-opacity disabled:opacity-50"
      >
        {pending
          ? "Enviando…"
          : isTransfer
            ? "Listo, ya transferí · Enviar mi pedido"
            : `Enviar mi pedido · ${formatMoney(total)}`}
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
