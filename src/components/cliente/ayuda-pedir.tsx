"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";

// Guía de primera visita en /pedir: hoja de 3 tarjetas que se abre sola una vez
// (localStorage) y un botón "?" fijo en el encabezado para volver a verla.
const KEY = "pedidos:v2:guia";

function yaVista(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return true; // sin storage no insistimos: el botón "?" sigue disponible
  }
}

function marcarVista() {
  try {
    window.localStorage.setItem(KEY, "1");
  } catch {
    /* sin acceso a localStorage */
  }
}

type Tarjeta = { titulo: string; texto: string; ejemplo: ReactNode };

const TARJETAS: Tarjeta[] = [
  {
    titulo: "Tocá + para agregar",
    texto: "Cada producto tiene un botón amarillo con un +. Tocalo y se suma a tu pedido.",
    ejemplo: (
      <div className="flex items-center gap-3 rounded-xl border border-line bg-card p-3">
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold">Hamburguesa</p>
          <p className="font-mono text-base font-semibold text-gold">$ 4.500</p>
        </div>
        <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gold text-3xl font-bold leading-none text-background">
          <span className="absolute inset-0 rounded-xl bg-gold opacity-60 motion-safe:animate-ping" />
          <span className="relative">+</span>
        </span>
      </div>
    ),
  },
  {
    titulo: "Tu pedido se arma abajo",
    texto:
      "Cuando agregás algo aparece un botón amarillo al pie de la pantalla. Tocalo para revisar lo que elegiste.",
    ejemplo: (
      <div className="flex items-center justify-between rounded-xl bg-gold px-4 py-3.5 text-base font-bold text-background">
        <span>
          Ver pedido · <span className="font-mono">2</span>
        </span>
        <span className="font-mono">$ 6.000</span>
      </div>
    ),
  },
  {
    titulo: "Elegí cómo pagar y confirmá",
    texto:
      "Elegí efectivo o transferencia y confirmá. Te damos un número: si pagás en efectivo, andá a pagarlo a la mesa del buffet.",
    ejemplo: (
      <div className="flex gap-2">
        <div className="flex flex-1 items-center gap-2 rounded-xl border-2 border-gold bg-card p-3">
          <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-gold">
            <span className="h-2.5 w-2.5 rounded-full bg-gold" />
          </span>
          <span className="text-base font-semibold">Efectivo</span>
        </div>
        <div className="talon flex flex-1 flex-col items-center justify-center px-3 py-2">
          <span className="font-display text-3xl leading-none">Nº 31</span>
          <span className="text-[11px] font-semibold">Tu número</span>
        </div>
      </div>
    ),
  },
];

export function AyudaPedir() {
  const [abierta, setAbierta] = useState(false);
  const [paso, setPaso] = useState(0);
  const botonRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const primarioRef = useRef<HTMLButtonElement>(null);

  // primera visita: se abre sola, apenas después de cargar para no tapar el arranque
  useEffect(() => {
    if (yaVista()) return;
    const id = setTimeout(() => {
      setPaso(0);
      setAbierta(true);
    }, 700);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    if (abierta) primarioRef.current?.focus();
  }, [abierta, paso]);

  const cerrar = useCallback(() => {
    marcarVista();
    setAbierta(false);
    botonRef.current?.focus();
  }, []);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      cerrar();
      return;
    }
    if (e.key !== "Tab") return;
    const items = sheetRef.current?.querySelectorAll<HTMLElement>("button, a[href]");
    if (!items || items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const t = TARJETAS[paso];
  const ultima = paso === TARJETAS.length - 1;

  return (
    <>
      <button
        ref={botonRef}
        type="button"
        onClick={() => {
          setPaso(0);
          setAbierta(true);
        }}
        aria-label="Ayuda: cómo hacer el pedido"
        aria-haspopup="dialog"
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-gold text-xl font-bold text-gold"
      >
        ?
      </button>

      {/* Portal a <body>: el encabezado usa backdrop-blur, que encierra a los
          "fixed" dentro de él y dejaba la hoja por detrás de la carta. */}
      {abierta &&
        createPortal(
        <div
          className="fixed inset-0 z-[55] flex items-end justify-center bg-black/55"
          onClick={(e) => {
            if (e.target === e.currentTarget) cerrar();
          }}
        >
          <div
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="guia-titulo"
            onKeyDown={onKey}
            className="w-full max-w-md rounded-t-3xl border border-b-0 border-line bg-background px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5 shadow-2xl motion-safe:animate-[paso-in_0.3s_ease-out]"
          >
            <div className="flex items-center justify-between gap-3">
              <p className="font-mono text-sm text-muted">
                Paso {paso + 1} de {TARJETAS.length}
              </p>
              <button
                type="button"
                onClick={cerrar}
                className="min-h-12 rounded-xl px-3 text-base font-semibold text-muted underline underline-offset-4"
              >
                Saltar
              </button>
            </div>

            <h2 id="guia-titulo" className="mt-1 font-display text-3xl uppercase leading-none">
              {t.titulo}
            </h2>
            <p className="mt-2 text-lg leading-snug">{t.texto}</p>
            <div aria-hidden className="mt-4">
              {t.ejemplo}
            </div>

            <div aria-hidden className="mt-4 flex justify-center gap-2">
              {TARJETAS.map((_, i) => (
                <span
                  key={i}
                  className={`h-2 rounded-full transition-all ${
                    i === paso ? "w-6 bg-gold" : "w-2 bg-line"
                  }`}
                />
              ))}
            </div>

            <div className="mt-4 flex gap-2">
              {paso > 0 && (
                <button
                  type="button"
                  onClick={() => setPaso(paso - 1)}
                  className="min-h-14 flex-1 rounded-xl border border-line px-3 text-base font-semibold"
                >
                  ← Atrás
                </button>
              )}
              <button
                ref={primarioRef}
                type="button"
                onClick={() => (ultima ? cerrar() : setPaso(paso + 1))}
                className="min-h-14 flex-[2] rounded-xl bg-gold px-3 text-lg font-bold text-background"
              >
                {ultima ? "¡Entendido!" : "Siguiente"}
              </button>
            </div>

            <Link
              href="/#preguntas"
              className="mt-2 flex min-h-12 items-center justify-center text-base font-semibold text-gold underline underline-offset-4"
            >
              Ver preguntas frecuentes
            </Link>
          </div>
        </div>,
          document.body,
        )}
    </>
  );
}
