"use client";

import { useRef, useState } from "react";
import {
  createAdjustmentAction,
  reopenAdjustmentAction,
  settleAdjustmentAction,
} from "@/app/actions";
import { elapsedLabel, formatMoney } from "@/lib/format";
import type { AdjustmentView } from "@/lib/admin";
import type { ActionResult, PaymentMethod } from "@/lib/types";
import { Modal } from "./modal";
import { useNow } from "./use-now";
import { useRun } from "./use-run";
import { digitsToInt, useSubmit } from "./use-submit";

export type AdjustTarget = {
  orderId: number;
  number: number;
  customerName: string;
  payment: PaymentMethod;
  // valores sugeridos (por ejemplo desde el vuelto)
  kind?: "devolver" | "cobrar";
  amount?: number;
  // si viene, se acepta el pago justo después de anotar la diferencia
  alsoAccept?: () => Promise<ActionResult>;
};

const METHOD_LABEL: Record<PaymentMethod, string> = {
  efectivo: "Efectivo",
  transferencia: "Transferencia",
};

// ===== Modal "Diferencia de plata" =====
export function AdjustmentModal({
  target,
  onClose,
}: {
  target: AdjustTarget | null;
  onClose: () => void;
}) {
  return (
    <Modal
      open={target !== null}
      onClose={onClose}
      title={target ? `Diferencia de plata #${target.number}` : "Diferencia de plata"}
    >
      {target && <AdjustmentForm target={target} onClose={onClose} />}
    </Modal>
  );
}

function AdjustmentForm({
  target,
  onClose,
}: {
  target: AdjustTarget;
  onClose: () => void;
}) {
  const { submit, pending, error } = useSubmit();
  // Si la diferencia ya se anotó y lo que falló fue aceptar el pago, el
  // reintento NO la vuelve a anotar (si no, la caja la cuenta dos veces).
  const [anotada, setAnotada] = useState(false);
  const anotadaRef = useRef(false);
  const [kind, setKind] = useState<"devolver" | "cobrar" | null>(
    target.kind ?? null,
  );
  const [amount, setAmount] = useState(
    target.amount ? String(target.amount) : "",
  );
  const [payment, setPayment] = useState<PaymentMethod>(target.payment);
  const [reason, setReason] = useState("");
  const value = digitsToInt(amount);
  const ready = kind !== null && value > 0;

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready || !kind) return;
        submit(
          async () => {
            if (!anotadaRef.current) {
              const res = await createAdjustmentAction({
                orderId: target.orderId,
                kind,
                amount: value,
                payment,
                reason: reason.trim(),
              });
              if (!res.ok || !target.alsoAccept) return res;
              anotadaRef.current = true;
              setAnotada(true);
            }
            if (!target.alsoAccept) return { ok: true } as const;
            return target.alsoAccept();
          },
          {
            success: {
              message: target.alsoAccept
                ? `Diferencia anotada y pago del #${target.number} aceptado`
                : `Diferencia anotada en el #${target.number}`,
            },
            onDone: onClose,
          },
        );
      }}
    >
      <p className="text-lg text-muted">
        Pedido de <b className="text-foreground">{target.customerName}</b>. Si
        pagó de más o de menos, anotalo y después se resuelve.
      </p>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold">¿Qué pasó?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            aria-pressed={kind === "devolver"}
            onClick={() => setKind("devolver")}
            className={`min-h-16 rounded-xl border-2 px-4 text-xl font-bold ${
              kind === "devolver"
                ? "border-amber-400 bg-amber-400 text-black"
                : "border-line hover:border-amber-400"
            }`}
          >
            Hay que devolverle
          </button>
          <button
            type="button"
            aria-pressed={kind === "cobrar"}
            onClick={() => setKind("cobrar")}
            className={`min-h-16 rounded-xl border-2 px-4 text-xl font-bold ${
              kind === "cobrar"
                ? "border-sky-400 bg-sky-400 text-black"
                : "border-line hover:border-sky-400"
            }`}
          >
            Nos debe
          </button>
        </div>
      </fieldset>

      <label className="flex flex-col gap-1">
        <span className="font-semibold">¿Cuánta plata?</span>
        <input
          inputMode="numeric"
          autoComplete="off"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))}
          placeholder="Ej: 500"
          className="min-h-14 rounded-xl border border-line bg-background px-4 font-mono text-3xl tabular-nums outline-none focus:border-gold"
        />
        {value > 0 && <span className="text-muted">{formatMoney(value)}</span>}
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold">¿Cómo se resuelve?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(["efectivo", "transferencia"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={payment === m}
              onClick={() => setPayment(m)}
              className={`min-h-12 rounded-xl border-2 px-4 text-lg font-semibold ${
                payment === m
                  ? "border-gold bg-gold text-background"
                  : "border-line hover:border-gold"
              }`}
            >
              {METHOD_LABEL[m]}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="flex flex-col gap-1">
        <span className="font-semibold">
          Motivo <span className="font-normal text-muted">(opcional)</span>
        </span>
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={140}
          placeholder="Ej: no teníamos vuelto"
          className="min-h-12 rounded-lg border border-line bg-background px-3 text-lg outline-none focus:border-gold"
        />
      </label>

      {error && (
        <p role="alert" className="rounded-lg bg-flag/15 px-3 py-2 text-flag">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          className="min-h-12 rounded-lg border border-line px-5 font-semibold"
        >
          Volver
        </button>
        <button
          type="submit"
          disabled={pending || !ready}
          className="min-h-12 rounded-lg bg-gold px-6 text-lg font-bold text-background disabled:opacity-40"
        >
          {anotada
            ? "Reintentar aceptar pago (la diferencia ya quedó anotada)"
            : target.alsoAccept
              ? "Anotar y aceptar pago"
              : "Anotar diferencia"}
        </button>
      </div>
    </form>
  );
}

// ===== Lista de diferencias pendientes (finanzas y caja del admin) =====
export function PendingAdjustmentsList({
  adjustments,
}: {
  adjustments: AdjustmentView[];
}) {
  const { run, pending } = useRun();
  const now = useNow();

  function settle(a: AdjustmentView) {
    const done = a.kind === "devolver" ? "devuelto" : "cobrado";
    run({
      action: () => settleAdjustmentAction(a.id),
      success: {
        message: `#${a.orderNumber}: ${formatMoney(a.amount)} ${done}`,
        actionLabel: "Deshacer",
        durationMs: 10000,
        onAction: () =>
          run({
            action: () => reopenAdjustmentAction(a.id),
            success: { message: `#${a.orderNumber} volvió a pendiente` },
          }),
      },
    });
  }

  if (adjustments.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-lg text-muted">
        No hay diferencias pendientes.
      </p>
    );
  }

  return (
    <ul className="grid gap-3 xl:grid-cols-2">
      {adjustments.map((a) => {
        const devolver = a.kind === "devolver";
        return (
          <li
            key={a.id}
            className={`rounded-xl border-2 bg-background p-4 ${
              devolver ? "border-amber-400/70" : "border-sky-400/70"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-lg font-semibold">
                  <span className="font-display text-2xl text-gold">
                    #{a.orderNumber}
                  </span>{" "}
                  {a.customerName}
                </p>
                <p className="text-sm text-muted">
                  {METHOD_LABEL[a.payment]}
                  {a.reason && ` · ${a.reason}`}
                </p>
                <p className="text-sm text-muted">
                  Lo anotó {a.createdBy}
                  {now > 0 && ` · ${elapsedLabel(a.createdAt, now)}`}
                </p>
              </div>
              <p
                className={`rounded-lg px-3 py-1 font-mono text-2xl font-bold tabular-nums ${
                  devolver ? "bg-amber-400 text-black" : "bg-sky-400 text-black"
                }`}
              >
                {devolver ? "Devolverle" : "Cobrarle"} {formatMoney(a.amount)}
              </p>
            </div>
            <button
              type="button"
              disabled={pending}
              onClick={() => settle(a)}
              className="mt-3 min-h-12 rounded-lg border-2 border-gold px-5 text-lg font-bold text-gold hover:bg-gold hover:text-background disabled:opacity-40"
            >
              {devolver ? "Ya se devolvió" : "Ya se cobró"}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// Panel plegable para finanzas, con contador.
export function PendingAdjustmentsPanel({
  adjustments,
}: {
  adjustments: AdjustmentView[];
}) {
  const [open, setOpen] = useState(adjustments.length > 0);
  return (
    <section
      aria-labelledby="titulo-diferencias"
      className="rounded-2xl border border-line bg-card p-4"
    >
      <h2 id="titulo-diferencias" className="m-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="panel-diferencias"
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-12 w-full items-center gap-3 text-left"
        >
          <span className="font-display text-2xl uppercase tracking-wide">
            Diferencias pendientes
          </span>
          <span
            className={`rounded-full px-3 font-mono text-base font-bold tabular-nums ${
              adjustments.length > 0
                ? "bg-amber-400 text-black"
                : "bg-soft text-muted"
            }`}
          >
            {adjustments.length}
          </span>
          <span aria-hidden className="ml-auto text-muted">
            {open ? "Ocultar" : "Ver"}
          </span>
        </button>
      </h2>
      {open && (
        <div id="panel-diferencias" className="mt-3">
          <PendingAdjustmentsList adjustments={adjustments} />
        </div>
      )}
    </section>
  );
}
