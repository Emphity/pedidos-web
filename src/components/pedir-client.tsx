"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { savedStateAction } from "@/app/actions";
import { readLocal } from "@/components/client-utils";
import { OrderForm } from "@/components/order-form";
import type { CatalogItem, ClientOrderState } from "@/lib/types";

const CODES_KEY = "pedidos:codes";
const PAYMENTS_KEY = "pedidos:payments";

function readCodes(): string[] {
  const raw = readLocal<string[]>(CODES_KEY, []);
  return Array.isArray(raw) ? raw.filter((c) => /^[A-Z0-9]{1,10}$/.test(c)) : [];
}

function writeCodes(codes: string[]) {
  try {
    window.localStorage.setItem(CODES_KEY, JSON.stringify(codes));
  } catch {
    // modo privado: no persiste, no rompe
  }
}

function readPayments(): Record<string, string> {
  const raw = readLocal<Record<string, string>>(PAYMENTS_KEY, {});
  return raw && typeof raw === "object" ? raw : {};
}

function writePayments(payments: Record<string, string>) {
  try {
    window.localStorage.setItem(PAYMENTS_KEY, JSON.stringify(payments));
  } catch {
    // modo privado: no persiste, no rompe
  }
}

function CopyValue({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard
          .writeText(value)
          .then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          })
          .catch(() => {});
      }}
      className="mt-1 flex w-fit items-center gap-2 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-white/90 hover:bg-white/20"
    >
      <span className="font-mono font-semibold">{value}</span>
      <span className={copied ? "font-semibold text-gold" : "underline"}>
        {copied ? "Copiado ✓" : "Copiar"}
      </span>
    </button>
  );
}

function CodeStatus({ state }: { state: ClientOrderState | undefined }) {
  if (!state) return null;
  if (state.paid && state.fullyReady) {
    return (
      <p className="mt-1 text-sm font-semibold text-flag">
        ¡Listo! Podés venir a retirarlo
      </p>
    );
  }
  if (state.started) {
    return (
      <>
        <p className="mt-1 text-sm font-semibold text-ink">
          {state.readyItems.length > 0
            ? "En preparación, pero ya podés retirar parte del pedido"
            : "En preparación"}
        </p>
        {state.readyItems.length > 0 && (
          <ul className="mt-1 list-disc pl-4 text-xs text-ink">
            {state.readyItems.map((label) => (
              <p key={label}>{label}</p>
            ))}
          </ul>
        )}
      </>
    );
  }
  if (state.paid) {
    return (
      <p className="mt-1 text-sm font-semibold text-ink">
        Pago confirmado · En espera
      </p>
    );
  }
  return (
    <p className="mt-1 text-sm font-medium text-muted">
      En espera
    </p>
  );
}

export function PedirClient({ catalog }: { catalog: CatalogItem[] }) {
  const [codes, setCodes] = useState<string[]>([]);
  const [payments, setPayments] = useState<Record<string, string>>({});
  const [states, setStates] = useState<Record<string, ClientOrderState>>({});
  const [view, setView] = useState<"codes" | "form">("form");
  const [mounted, setMounted] = useState(false);
  const codesRef = useRef<string[]>([]);
  useEffect(() => {
    codesRef.current = codes;
  }, [codes]);

  const applyStates = useCallback(
    (current: string[], next: Record<string, ClientOrderState>) => {
      setStates(next);
      const alive = current.filter((code) => next[code]?.active !== false);
      if (alive.length === current.length) return;
      writeCodes(alive);
      setCodes(alive);
      const stored = readPayments();
      if (Object.keys(stored).length > 0) {
        const kept = Object.fromEntries(
          Object.entries(stored).filter(([code]) => alive.includes(code)),
        );
        setPayments(kept);
        writePayments(kept);
      }
      if (alive.length === 0) setView("form");
    },
    [],
  );

  const syncStates = useCallback(async () => {
    const current = codesRef.current;
    if (current.length === 0) return;
    const next = await savedStateAction(current);
    applyStates(current, next);
  }, [applyStates]);

  const purge = useCallback(async () => {
    const current = codesRef.current;
    if (current.length === 0) {
      setView("form");
      return;
    }
    const next = await savedStateAction(current);
    applyStates(current, next);
  }, [applyStates]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- primer hydrate: localStorage es un sistema externo
    setCodes(readCodes());
    setPayments(readPayments());
    setMounted(true);
  }, []);

  useEffect(() => {
    void purge();
  }, [purge]);

  useEffect(() => {
    const source = new EventSource("/api/events");
    source.onmessage = () => {
      if (document.visibilityState === "visible") void syncStates();
    };
    return () => source.close();
  }, [syncStates]);

  function handlePlaced(
    code: string,
    payment: "efectivo" | "transferencia",
  ) {
    const next = [...codesRef.current.filter((c) => c !== code), code];
    writeCodes(next);
    setCodes(next);
    const nextPayments = { ...readPayments(), [code]: payment };
    writePayments(nextPayments);
    setPayments(nextPayments);
    setView("codes");
  }

  const visibleCodes = mounted ? codes : [];
  const showForm = mounted && (view === "form" || visibleCodes.length === 0);
  const unpaidTransfer = visibleCodes.filter(
    (code) => payments[code] === "transferencia" && states[code] && !states[code].paid,
  );

  return (
    <div className="mx-auto w-full max-w-md px-4 py-6">
      {!showForm && (
        <section className="mb-4 rounded-xl border border-navy/30 bg-navy p-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gold">
            {visibleCodes.length > 1 ? "Códigos de retiro" : "Código de retiro"}
          </h2>
          <div className="mt-2 flex flex-col gap-2">
            {visibleCodes.map((code) => (
              <div key={code} className="flex items-center justify-between gap-2">
                <span className="rounded-lg bg-gold px-3 py-1.5 font-mono text-xl font-bold tracking-widest text-navy">
                  {code}
                </span>
                <div className="text-right text-xs text-white/80">
                  <CodeStatus state={states[code]} />
                </div>
              </div>
            ))}
          </div>
          {unpaidTransfer.length > 0 && (
            <div className="mt-3 rounded-lg bg-white/10 p-3 text-xs text-white/90">
              <p className="font-semibold text-gold">
                Falta el pago de {unpaidTransfer.length > 1 ? "estos pedidos" : "este pedido"}:{" "}
                {unpaidTransfer.join(", ")}
              </p>
              <p className="mt-1">
                Transferí y mandá el comprobante por WhatsApp con el código, entonces, confirmamos el pago.
              </p>
              <div className="mt-2 flex flex-col items-start gap-1">
                <CopyValue value="[ALIAS]" />
                <CopyValue value="[TELÉFONO]" />
              </div>
            </div>
          )}
          <p className="mt-3 text-xs text-white/80">
            Las bebidas se retiran en el puesto de bebidas cuando quieras. La
            comida te avisamos acá mismo cuando esté lista.
          </p>
          <button
            type="button"
            onClick={() => setView("form")}
            className="mt-3 rounded-lg bg-gold px-4 py-2 text-sm font-bold text-navy"
          >
            Hacer otro pedido
          </button>
        </section>
      )}

      {showForm && (
        <OrderForm
          catalog={catalog}
          onPlaced={handlePlaced}
          showDeliveredNote
        />
      )}
    </div>
  );
}
