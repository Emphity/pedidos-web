"use client";

import type { ClientOrderView, OrderStatus } from "@/lib/types";
import { elapsedLabel, formatMoney, lineLabel, statusLabel } from "@/lib/format";
import { OpcionesChips } from "./carrito";

type SelloCfg = { text: string; cls: string; animated: boolean };

export function selloFor(status: OrderStatus): SelloCfg {
  switch (status) {
    case "pendiente_pago":
      return { text: "Esperando pago", cls: "text-navy", animated: false };
    case "en_cola":
    case "en_preparacion":
      return { text: "En cocina", cls: "text-navy", animated: true };
    case "listo":
      return { text: "Listo", cls: "text-flag", animated: true };
    case "entregado":
      return { text: "Retirado", cls: "text-tinta/70", animated: true };
    case "rechazado":
      return { text: "Pago no encontrado", cls: "text-flag", animated: true };
    case "cancelado":
      return { text: "Cancelado", cls: "text-tinta/60", animated: false };
  }
}

export function statusMessage(o: ClientOrderView): string {
  switch (o.status) {
    case "pendiente_pago":
      return o.payment === "efectivo"
        ? `Andá a pagar en efectivo a la mesa del buffet y mostrá el número ${o.number}. Si no pagás, tu pedido no se prepara.`
        : "Estamos verificando tu transferencia. Cuando la confirmemos, el pedido pasa a cocina.";
    case "rechazado":
      return `No encontramos tu pago${
        o.rejectionReason ? `: ${o.rejectionReason}` : ""
      }. Corregí el nombre del titular y volvé a enviarlo, o cancelá el pedido.`;
    case "en_cola":
      return "Pago confirmado. Tu pedido espera su turno en cocina.";
    case "en_preparacion":
      return o.claimedBy
        ? `Lo está preparando ${o.claimedBy}.`
        : "Lo están preparando en cocina.";
    case "listo":
      return `Tu pedido está listo. Retiralo en el mostrador con el número ${o.number}.`;
    case "entregado":
      return "Ya lo retiraste. Que lo disfrutes.";
    case "cancelado":
      return "El pedido se canceló. Si fue un error, hacé uno nuevo.";
  }
}

const STEPS = ["Pago", "Cocina", "Listo", "Retirado"] as const;

function stepIndex(s: OrderStatus): number {
  switch (s) {
    case "pendiente_pago":
    case "rechazado":
      return 0;
    case "en_cola":
    case "en_preparacion":
      return 1;
    case "listo":
      return 2;
    case "entregado":
      return 3;
    default:
      return -1;
  }
}

export function EstadoStepper({ status }: { status: OrderStatus }) {
  const current = stepIndex(status);
  if (current < 0) return null;
  const problem = status === "rechazado";
  return (
    <ol aria-label="Progreso del pedido" className="grid grid-cols-4 gap-1">
      {STEPS.map((label, i) => {
        const done = i < current || (i === current && status === "entregado");
        const active = i === current && !done;
        return (
          <li
            key={label}
            aria-current={active ? "step" : undefined}
            className="flex flex-col items-center gap-1.5 text-center"
          >
            <span
              aria-hidden
              className={`flex h-8 w-8 items-center justify-center rounded-full border-2 text-sm font-bold transition-colors ${
                done
                  ? "border-gold bg-gold text-background"
                  : active
                    ? problem
                      ? "border-flag bg-flag text-white"
                      : "border-gold text-gold"
                    : "border-line text-muted"
              }`}
            >
              {done ? "✓" : i + 1}
            </span>
            <span
              className={`text-xs ${
                active ? "font-bold text-foreground" : "text-muted"
              }`}
            >
              {label}
              <span className="sr-only">
                {done ? " (hecho)" : active ? " (paso actual)" : ""}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function Talon({ order, now }: { order: ClientOrderView; now: number }) {
  const sello = selloFor(order.status);
  return (
    <article className="talon px-6 pb-6 pt-5" aria-label={`Pedido número ${order.number}`}>
      <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-widest opacity-70">
        <span>Fiesta de Promesas</span>
        <span>{elapsedLabel(order.createdAt, now)}</span>
      </div>
      <div className="relative mt-1">
        <p className="font-display text-[5.5rem] uppercase leading-[0.95]">
          <span className="text-[0.5em] align-top">Nº</span> {order.number}
        </p>
        <p className="-mt-1 text-lg font-semibold">{order.customerName}</p>
        <span
          key={order.status}
          className={`sello ${sello.cls} ${
            sello.animated ? "sello-animado" : ""
          } absolute right-0 top-2 max-w-[9.5rem] text-center text-xl leading-tight`}
        >
          {sello.text}
        </span>
      </div>

      <div className="talon-corte my-4" />
      <ul className="flex flex-col gap-2.5">
        {order.lines.map((l) => (
          <li key={l.id} className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold leading-snug">
                <span className="sr-only">{lineLabel(l)}</span>
                <span aria-hidden>
                  {l.qty}× {l.productName}
                </span>
              </p>
              <div aria-hidden>
                <OpcionesChips removed={l.removed} added={l.added} notes={l.notes} light />
              </div>
            </div>
            <span aria-hidden className="shrink-0 font-mono text-sm tabular-nums">
              {formatMoney(l.unitPrice * l.qty)}
            </span>
          </li>
        ))}
      </ul>
      <div className="talon-corte my-4" />
      <div className="flex items-baseline justify-between">
        <span className="font-mono text-xs uppercase tracking-widest">
          Total · {order.payment === "efectivo" ? "efectivo" : "transferencia"}
        </span>
        <span className="font-mono text-2xl font-bold tabular-nums">
          {formatMoney(order.total)}
        </span>
      </div>
    </article>
  );
}

export function TalonCompacto({
  order,
  onOpen,
}: {
  order: ClientOrderView;
  onOpen: () => void;
}) {
  const sello = selloFor(order.status);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Pedido ${order.number}: ${statusLabel(order.status)}. Ver detalle`}
      className="talon flex min-h-16 w-full items-center gap-3 px-5 py-3 text-left"
    >
      <span className="font-display text-4xl leading-none">Nº {order.number}</span>
      <span className="min-w-0 flex-1 text-sm leading-snug">
        <span className="block truncate font-semibold">{order.customerName}</span>
        <span className="block truncate opacity-75">{statusMessage(order)}</span>
      </span>
      <span
        className={`sello ${sello.cls} shrink-0 text-center text-xs leading-tight`}
        aria-hidden
      >
        {sello.text}
      </span>
    </button>
  );
}
