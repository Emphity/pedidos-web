"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { savedStateAction } from "@/app/actions";
import { readLocal } from "@/components/client-utils";
import { OrderForm } from "@/components/order-form";
import { TABLE_NUMBERS, TABLE_SECTIONS } from "@/lib/config";
import type { CatalogItem } from "@/lib/types";

const CODES_KEY = "pedidos:codes";

type Contacto = {
  customer: string;
  tableSection: string;
  tableNumber: string;
};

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

function readContacto(): Contacto {
  const raw = readLocal<Contacto>(CODES_KEY.replace("codes", "contacto"), {
    customer: "",
    tableSection: "",
    tableNumber: "",
  });
  return {
    customer: typeof raw.customer === "string" ? raw.customer : "",
    tableSection: (TABLE_SECTIONS as readonly string[]).includes(raw.tableSection)
      ? raw.tableSection
      : "",
    tableNumber: (TABLE_NUMBERS as readonly string[]).includes(raw.tableNumber)
      ? raw.tableNumber
      : "",
  };
}

function writeContacto(c: Contacto) {
  try {
    window.localStorage.setItem(
      CODES_KEY.replace("codes", "contacto"),
      JSON.stringify(c),
    );
  } catch {
    // modo privado: no persiste, no rompe
  }
}

export function PedirClient({ catalog }: { catalog: CatalogItem[] }) {
  const [codes, setCodes] = useState<string[]>([]);
  const [contacto, setContacto] = useState<Contacto>({
    customer: "",
    tableSection: "",
    tableNumber: "",
  });
  const [view, setView] = useState<"codes" | "form">("form");
  const [mounted, setMounted] = useState(false);
  const codesRef = useRef<string[]>([]);
  useEffect(() => {
    codesRef.current = codes;
  }, [codes]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- primer hydrate: localStorage es un sistema externo
    setCodes(readCodes());
     
    setContacto(readContacto());
     
    setMounted(true);
  }, []);

  const purge = useCallback(async () => {
    const current = codesRef.current;
    if (current.length === 0) {
      setView("form");
      return;
    }
    const states = await savedStateAction(current);
    const next = current.filter((code) => states[code] !== false);
    writeCodes(next);
    setCodes(next);
    if (next.length === 0) setView("form");
  }, []);

  useEffect(() => {
    void purge();
  }, [purge]);

  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void purge();
    }, 5000);
    return () => clearInterval(id);
  }, [purge]);

  function handlePlaced(code: string) {
    const next = [...codesRef.current.filter((c) => c !== code), code];
    writeCodes(next);
    setCodes(next);
    writeContacto(contacto);
    setView("codes");
  }

  const visibleCodes = mounted ? codes : [];
  const showForm = mounted && (view === "form" || visibleCodes.length === 0);

  return (
    <div className="mx-auto w-full max-w-md px-4 py-6">
      {!showForm && (
        <section className="mb-4 rounded-xl border border-navy/30 bg-navy p-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gold">
            {visibleCodes.length > 1 ? "Códigos de retiro" : "Código de retiro"}
          </h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {visibleCodes.map((code) => (
              <span
                key={code}
                className="rounded-lg bg-gold px-3 py-1.5 font-mono text-xl font-bold tracking-widest text-navy"
              >
                {code}
              </span>
            ))}
          </div>
          <p className="mt-3 text-xs text-white/80">
            Tené a mano el código: al retirar el pedido, el mozo lo
            confirma con vos. Cuando el pedido sea entregado, este código deja
            de mostrarse.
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
          prefill={
            contacto.customer
              ? { customer: contacto.customer, tableSection: contacto.tableSection, tableNumber: contacto.tableNumber }
              : undefined
          }
          onPlaced={handlePlaced}
          showDeliveredNote
        />
      )}
    </div>
  );
}
