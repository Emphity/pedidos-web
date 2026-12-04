"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";

type Paso = { titulo: string; texto: string; mock: ReactNode };

// ---------- mini celulares: UI de mentira armada con los mismos estilos de la app ----------
function Celular({ children }: { children: ReactNode }) {
  return (
    <div
      aria-hidden
      className="mx-auto w-[220px] rounded-[2rem] border-[5px] border-line bg-background p-3 shadow-xl"
    >
      <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-line" />
      <div className="flex min-h-[250px] flex-col gap-2.5">{children}</div>
    </div>
  );
}

function MockPedir() {
  return (
    <Celular>
      <p className="font-display text-lg uppercase leading-none">Hacé tu pedido</p>
      <div className="flex gap-1.5">
        <span className="flex-1 rounded-lg bg-gold py-1.5 text-center text-xs font-semibold text-background">
          Comida
        </span>
        <span className="flex-1 rounded-lg border border-line bg-card py-1.5 text-center text-xs font-semibold">
          Bebidas
        </span>
      </div>
      <div className="flex items-center gap-2 rounded-xl border border-line bg-card p-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Hamburguesa</p>
          <p className="font-mono text-sm font-semibold text-gold">$ 4.500</p>
        </div>
        <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gold text-2xl font-bold text-background">
          <span className="absolute inset-0 rounded-xl bg-gold opacity-60 motion-safe:animate-ping" />
          <span className="relative">+</span>
        </span>
      </div>
      <div className="flex items-center gap-2 rounded-xl border border-line bg-card p-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Gaseosa</p>
          <p className="font-mono text-sm font-semibold text-gold">$ 1.500</p>
        </div>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gold text-2xl font-bold text-background">
          +
        </span>
      </div>
      <p className="mt-auto rounded-xl bg-gold py-2 text-center text-sm font-bold text-background">
        Ver pedido · 1
      </p>
    </Celular>
  );
}

function MockPagar() {
  return (
    <Celular>
      <p className="font-display text-lg uppercase leading-none">¿Cómo pagás?</p>
      <div className="flex items-center gap-2 rounded-xl border-2 border-gold bg-card p-2.5">
        <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-gold">
          <span className="h-2.5 w-2.5 rounded-full bg-gold" />
        </span>
        <span className="text-sm font-semibold">Efectivo</span>
      </div>
      <div className="flex items-center gap-2 rounded-xl border border-line bg-card p-2.5">
        <span className="h-5 w-5 rounded-full border-2 border-line" />
        <span className="text-sm font-semibold">Transferencia</span>
      </div>
      <p className="mt-auto rounded-xl bg-gold py-2 text-center text-sm font-bold text-background">
        Confirmar pedido
      </p>
      <div className="talon px-3 py-2 text-center">
        <p className="font-display text-3xl leading-none">Nº 31</p>
        <p className="text-[11px] font-semibold leading-tight">Mostrá tu número en finanzas</p>
      </div>
    </Celular>
  );
}

function MockRetirar() {
  return (
    <Celular>
      <div className="talon px-3 pb-3 pt-2">
        <p className="font-mono text-[9px] uppercase tracking-widest opacity-70">
          Fiesta de Promesas
        </p>
        <div className="relative">
          <p className="font-display text-5xl uppercase leading-none">
            <span className="align-top text-2xl">Nº</span> 31
          </p>
          <span className="sello sello-animado absolute right-0 top-1 text-lg text-flag">
            Listo
          </span>
        </div>
        <p className="text-[11px] font-semibold">Retiralo en el mostrador</p>
      </div>
      <div className="rounded-xl border border-line bg-[#05080f] p-2.5 text-center">
        <p className="font-mono text-[9px] uppercase tracking-widest text-muted">
          TV del mostrador
        </p>
        <p className="mt-1 text-[10px] font-semibold uppercase text-gold">Listos</p>
        <p className="mt-0.5 flex justify-center gap-2 font-display text-3xl leading-none">
          <span>29</span>
          <span>30</span>
          <span className="rounded bg-gold px-1 text-background">31</span>
        </p>
      </div>
    </Celular>
  );
}

const PASOS: Paso[] = [
  {
    titulo: "Pedí",
    texto:
      "Tocá el botón amarillo + en lo que quieras comer o tomar. Si querés, sacale o sumale ingredientes. Después tocá “Ver pedido”.",
    mock: <MockPedir />,
  },
  {
    titulo: "Pagá",
    texto:
      "Elegí cómo pagar y confirmá. Te damos un número: mostralo en la mesa de finanzas para pagar.",
    mock: <MockPagar />,
  },
  {
    titulo: "Retirá",
    texto:
      "Cuando tu comida esté lista te avisamos en el celular y tu número aparece en la TV del mostrador. Dejá esta página abierta.",
    mock: <MockRetirar />,
  },
];

const AUTO_MS = 7000;

export function ComoFunciona({ pedirHref }: { pedirHref: string }) {
  const baseId = useId();
  const [idx, setIdx] = useState(0);
  const [manual, setManual] = useState(false);
  const downX = useRef<number | null>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // avance automático suave: se corta con cualquier interacción y no corre con movimiento reducido
  useEffect(() => {
    if (manual) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") setIdx((i) => (i + 1) % PASOS.length);
    }, AUTO_MS);
    return () => clearInterval(id);
  }, [manual]);

  const ir = (i: number, foco = false) => {
    const n = Math.max(0, Math.min(PASOS.length - 1, i));
    setManual(true);
    setIdx(n);
    if (foco) tabRefs.current[n]?.focus();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      ir((idx + 1) % PASOS.length, true);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      ir((idx + PASOS.length - 1) % PASOS.length, true);
    } else if (e.key === "Home") {
      e.preventDefault();
      ir(0, true);
    } else if (e.key === "End") {
      e.preventDefault();
      ir(PASOS.length - 1, true);
    }
  };

  const paso = PASOS[idx];
  const ultimo = idx === PASOS.length - 1;

  return (
    <section
      aria-labelledby="como-funciona"
      className="mx-auto w-full max-w-md px-4 pt-10 md:max-w-3xl"
    >
      <h2 id="como-funciona" className="font-display text-4xl uppercase leading-none">
        Cómo funciona
      </h2>
      <p className="mt-2 text-base text-muted">Son 3 pasos. Tocá cada uno para verlo.</p>

      <div
        role="tablist"
        aria-label="Pasos para pedir"
        onKeyDown={onKey}
        className="mt-5 grid grid-cols-3 gap-2"
      >
        {PASOS.map((p, i) => {
          const activo = i === idx;
          return (
            <button
              key={p.titulo}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              id={`${baseId}-tab-${i}`}
              role="tab"
              type="button"
              aria-selected={activo}
              aria-controls={`${baseId}-panel`}
              tabIndex={activo ? 0 : -1}
              onClick={() => ir(i)}
              className={`flex min-h-14 flex-col items-center justify-center rounded-xl border px-2 py-1.5 transition-colors ${
                activo
                  ? "border-gold bg-gold text-background"
                  : "border-line bg-card text-foreground"
              }`}
            >
              <span className="font-mono text-xs opacity-80">Paso {i + 1}</span>
              <span className="text-lg font-bold leading-tight">{p.titulo}</span>
            </button>
          );
        })}
      </div>

      <div
        id={`${baseId}-panel`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${idx}`}
        tabIndex={0}
        onPointerDown={(e) => {
          downX.current = e.clientX;
        }}
        onPointerUp={(e) => {
          if (downX.current === null) return;
          const dx = e.clientX - downX.current;
          downX.current = null;
          if (Math.abs(dx) > 50) ir(idx + (dx < 0 ? 1 : -1));
        }}
        onPointerCancel={() => {
          downX.current = null;
        }}
        style={{ touchAction: "pan-y" }}
        className="mt-4 rounded-2xl border border-line bg-card p-5 md:grid md:grid-cols-2 md:items-center md:gap-8"
      >
        <div>
          <p className="font-display text-3xl uppercase leading-none text-gold">
            {idx + 1}. {paso.titulo}
          </p>
          <p className="mt-3 text-lg leading-relaxed">{paso.texto}</p>
          <div className="mt-5 flex gap-2">
            <button
              type="button"
              onClick={() => ir(idx - 1)}
              disabled={idx === 0}
              className="min-h-12 flex-1 rounded-xl border border-line px-3 text-base font-semibold disabled:opacity-40"
            >
              ← Anterior
            </button>
            {!ultimo && (
              <button
                type="button"
                onClick={() => ir(idx + 1)}
                className="min-h-12 flex-1 rounded-xl border border-gold px-3 text-base font-semibold text-gold"
              >
                Siguiente →
              </button>
            )}
          </div>
        </div>
        <div key={idx} className="mt-6 motion-safe:animate-[paso-in_0.35s_ease-out] md:mt-0">
          {paso.mock}
        </div>
      </div>

      <Link
        href={pedirHref}
        className="mt-5 flex min-h-14 w-full items-center justify-center rounded-xl bg-gold px-5 text-lg font-bold text-navy shadow-md transition-transform active:scale-[0.98]"
      >
        Empezar mi pedido
      </Link>
    </section>
  );
}
