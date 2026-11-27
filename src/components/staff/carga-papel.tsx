"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { placeManualOrderAction } from "@/app/actions";
import { formatMoney } from "@/lib/format";
import type { CatalogItem } from "@/lib/types";
import { ToastProvider, useToasts } from "./toast";

type Payment = "efectivo" | "transferencia";
type Destino = "en_cola" | "entregado";

export function CargaPapel({ catalog }: { catalog: CatalogItem[] }) {
  return (
    <ToastProvider>
      <Form catalog={catalog} />
    </ToastProvider>
  );
}

function Toggle({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`min-h-14 flex-1 rounded-xl border-2 px-4 text-lg font-bold ${
        pressed
          ? "border-gold bg-gold text-background"
          : "border-line bg-card text-foreground hover:border-gold"
      }`}
    >
      {children}
    </button>
  );
}

function Form({ catalog }: { catalog: CatalogItem[] }) {
  const { push } = useToasts();
  const [pending, start] = useTransition();
  const [paperNumber, setPaperNumber] = useState("");
  const [name, setName] = useState("");
  const [payment, setPayment] = useState<Payment>("efectivo");
  // Sin destino elegido de entrada, y se borra después de cada talón: si
  // quedara marcado "Ya se entregó", un talón sin cocinar nunca llegaría a la
  // cocina. Elegirlo cada vez es un toque más, pero evita ese error.
  const [destino, setDestino] = useState<Destino | null>(null);
  const [qty, setQty] = useState<Record<number, number>>({});
  const [error, setError] = useState<string | null>(null);
  const firstField = useRef<HTMLInputElement>(null);

  const available = catalog.filter((p) => p.available && p.stock > 0);
  const unavailable = catalog.filter((p) => !(p.available && p.stock > 0));
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const chosen = Object.entries(qty)
    .filter(([, q]) => q > 0)
    .map(([id, q]) => ({ product: byId.get(Number(id)), qty: q }))
    .filter((l): l is { product: CatalogItem; qty: number } => !!l.product);
  const total = chosen.reduce((s, l) => s + l.product.price * l.qty, 0);
  const canSubmit =
    chosen.length > 0 && name.trim().length > 0 && destino !== null && !pending;

  function change(p: CatalogItem, delta: number) {
    setQty((cur) => {
      const next = Math.max(0, Math.min(50, p.stock, (cur[p.id] ?? 0) + delta));
      return { ...cur, [p.id]: next };
    });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit || !destino) return;
    setError(null);
    start(async () => {
      let result: Awaited<ReturnType<typeof placeManualOrderAction>>;
      try {
        result = await placeManualOrderAction({
          paperNumber: paperNumber.trim() || undefined,
          customerName: name.trim(),
          payment,
          destino,
          lines: chosen.map((l) => ({
            productId: l.product.id,
            qty: l.qty,
          })),
        });
      } catch {
        result = {
          ok: false,
          error:
            "No pudimos conectar con el servidor. Revisá la red y probá de nuevo.",
        };
      }
      if (!result.ok) {
        setError(result.error);
        return;
      }
      push({ message: `Cargado. Pedido N° ${result.number} del sistema.` });
      // Se mantiene el pago (suele repetirse); el destino se vuelve a elegir.
      setDestino(null);
      setPaperNumber("");
      setName("");
      setQty({});
      firstField.current?.focus();
    });
  }

  return (
    <form onSubmit={submit} className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-4xl uppercase tracking-wide">
          Cargar pedidos en papel
        </h1>
        <Link
          href="/finanzas"
          className="flex min-h-12 items-center rounded-lg border border-line px-4 font-semibold text-muted hover:text-foreground"
        >
          Volver a Finanzas
        </Link>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-[10rem_1fr]">
        <label className="flex flex-col gap-1 font-semibold">
          N° de talón
          <input
            ref={firstField}
            value={paperNumber}
            onChange={(e) => setPaperNumber(e.target.value)}
            placeholder="P-001"
            autoComplete="off"
            className="min-h-12 rounded-lg border border-line bg-soft px-3 text-lg font-normal"
          />
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          Nombre
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nombre de quien pidió"
            autoComplete="off"
            maxLength={60}
            className="min-h-12 rounded-lg border border-line bg-soft px-3 text-lg font-normal"
          />
        </label>
      </div>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <fieldset>
          <legend className="mb-1 font-semibold">Pago</legend>
          <div className="flex gap-2">
            <Toggle
              pressed={payment === "efectivo"}
              onClick={() => setPayment("efectivo")}
            >
              Efectivo
            </Toggle>
            <Toggle
              pressed={payment === "transferencia"}
              onClick={() => setPayment("transferencia")}
            >
              Transferencia
            </Toggle>
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-1 font-semibold">
            Qué hacemos con el pedido
            {destino === null && (
              <span className="ml-2 font-normal text-gold">(elegí una opción)</span>
            )}
          </legend>
          <div className="flex gap-2">
            <Toggle
              pressed={destino === "en_cola"}
              onClick={() => setDestino("en_cola")}
            >
              Mandar a cocina
            </Toggle>
            <Toggle
              pressed={destino === "entregado"}
              onClick={() => setDestino("entregado")}
            >
              Ya se entregó
            </Toggle>
          </div>
        </fieldset>
      </div>

      <h2 className="mt-8 font-display text-2xl uppercase tracking-wide">
        Productos
      </h2>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {available.map((p) => {
          const q = qty[p.id] ?? 0;
          return (
            <li
              key={p.id}
              className={`flex flex-col gap-2 rounded-xl border-2 p-3 ${
                q > 0 ? "border-gold bg-soft" : "border-line bg-card"
              }`}
            >
              <div>
                <p className="text-lg font-bold leading-tight">{p.name}</p>
                <p className="text-muted">
                  {formatMoney(p.price)} · quedan {p.stock}
                </p>
              </div>
              {q === 0 ? (
                <button
                  type="button"
                  onClick={() => change(p, 1)}
                  aria-label={`Agregar ${p.name}`}
                  className="min-h-12 rounded-lg border border-gold font-bold text-gold hover:bg-gold hover:text-background"
                >
                  Agregar
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => change(p, -1)}
                    aria-label={`Sacar uno de ${p.name}`}
                    className="min-h-12 min-w-12 rounded-lg border border-line bg-card text-2xl font-bold"
                  >
                    −
                  </button>
                  <span
                    role="status"
                    aria-label={`${q} de ${p.name}`}
                    className="min-w-10 flex-1 text-center text-2xl font-bold tabular-nums"
                  >
                    {q}
                  </span>
                  <button
                    type="button"
                    onClick={() => change(p, 1)}
                    disabled={q >= Math.min(50, p.stock)}
                    aria-label={`Sumar uno de ${p.name}`}
                    className="min-h-12 min-w-12 rounded-lg border border-line bg-card text-2xl font-bold disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {unavailable.length > 0 && (
        <p className="mt-3 text-muted">
          Sin stock o no disponibles: {unavailable.map((p) => p.name).join(", ")}.
        </p>
      )}

      <div className="sticky bottom-0 -mx-4 mt-6 border-t border-line bg-background px-4 py-3">
        {error && (
          <p
            role="alert"
            className="mb-3 rounded-lg border border-flag bg-[#2a0f17] px-4 py-3 font-medium text-white"
          >
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xl">
            Total{" "}
            <span className="font-display text-4xl text-gold tabular-nums">
              {formatMoney(total)}
            </span>
          </p>
          <button
            type="submit"
            disabled={!canSubmit}
            className="min-h-14 rounded-xl bg-gold px-8 text-lg font-bold text-background disabled:opacity-40"
          >
            {pending ? "Cargando…" : "Cargar pedido"}
          </button>
        </div>
        {!canSubmit && !pending && (
          <p className="mt-1 text-sm text-muted">Falta el nombre o algún producto.</p>
        )}
      </div>
    </form>
  );
}
