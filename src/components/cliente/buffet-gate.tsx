"use client";

import { useState } from "react";
import Image from "next/image";
import { useNow } from "@/components/staff/use-now";
import { BUFFET_OPENS_AT, BUFFET_OPENS_LABEL } from "@/lib/config";

// Cartel "el buffet se habilita a las 20:15". Usa la hora del servidor para
// corregir celulares con el reloj mal, y se abre solo cuando llega la hora.
//   mode="page"  : tapa la pantalla de pedir hasta que abra (no se puede cerrar)
//   mode="modal" : aviso en el inicio, se puede cerrar para mirar la carta

function useServerClock(serverNow: number): number {
  // Diferencia entre el reloj del servidor y el del celular (se calcula una vez).
  const [skew] = useState(() => serverNow - Date.now());
  const now = useNow();
  return now === 0 ? serverNow : now + skew;
}

function falta(ms: number): string {
  const totalMin = Math.ceil(ms / 60_000);
  if (totalMin <= 1) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${s} s`;
  }
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

function Cartel({ msLeft, onClose }: { msLeft: number; onClose?: () => void }) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="buffet-titulo"
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 p-5 backdrop-blur-sm"
    >
      <div className="w-full max-w-sm rounded-3xl border-4 border-gold bg-card p-6 text-center shadow-2xl">
        <Image
          src="/logo-512.png"
          alt=""
          width={72}
          height={72}
          className="mx-auto rounded-full bg-white p-1"
        />
        <p className="mt-4 text-sm font-semibold uppercase tracking-widest text-muted">
          Buffet virtual
        </p>
        <h2 id="buffet-titulo" className="mt-1 font-display text-4xl uppercase leading-tight">
          Se habilita a las
        </h2>
        <p className="mt-2 font-display text-7xl leading-none text-gold tabular-nums">
          {BUFFET_OPENS_LABEL}
        </p>
        <p className="mt-1 text-base text-muted">hs (hora argentina)</p>
        <p className="mt-5 rounded-xl bg-soft px-3 py-3 text-lg font-semibold" aria-live="polite">
          Faltan <span className="font-mono tabular-nums text-gold">{falta(msLeft)}</span>
        </p>
        <p className="mt-3 text-sm text-muted">
          Dejá esta pantalla abierta: se abre sola cuando llegue la hora.
        </p>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="mt-5 min-h-12 w-full rounded-xl border border-line px-4 text-base font-semibold"
          >
            Ver la carta mientras tanto
          </button>
        )}
      </div>
    </div>
  );
}

export function BuffetGate({
  serverNow,
  mode,
  children,
}: {
  serverNow: number;
  mode: "page" | "modal";
  children?: React.ReactNode;
}) {
  const now = useServerClock(serverNow);
  const [closed, setClosed] = useState(false);
  const msLeft = BUFFET_OPENS_AT - now;
  const open = msLeft <= 0;

  if (mode === "page") {
    return open ? <>{children}</> : <Cartel msLeft={msLeft} />;
  }
  return (
    <>
      {children}
      {!open && !closed && <Cartel msLeft={msLeft} onClose={() => setClosed(true)} />}
    </>
  );
}
