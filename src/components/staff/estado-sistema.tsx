"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Estado =
  | { kind: "cargando" }
  | { kind: "ok"; latencyMs: number; at: Date }
  | { kind: "caida"; at: Date };

function latencyColor(ms: number): string {
  // La base está en la nube: ~250 ms es lo normal.
  if (ms < 400) return "text-emerald-400";
  if (ms < 1000) return "text-amber-400";
  return "text-red-400";
}

export function EstadoSistema() {
  const [estado, setEstado] = useState<Estado>({ kind: "cargando" });

  useEffect(() => {
    let vivo = true;
    async function check() {
      let next: Estado;
      try {
        const res = await fetch("/api/health", { cache: "no-store" });
        const data = await res.json();
        next =
          res.ok && data?.db?.ok
            ? {
                kind: "ok",
                latencyMs: Number(data.db.latencyMs) || 0,
                at: new Date(),
              }
            : { kind: "caida", at: new Date() };
      } catch {
        next = { kind: "caida", at: new Date() };
      }
      if (vivo) setEstado(next);
    }
    check();
    const id = setInterval(check, 10_000);
    return () => {
      vivo = false;
      clearInterval(id);
    };
  }, []);

  const hora = (d: Date) =>
    d.toLocaleTimeString("es-AR", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });

  return (
    <section
      aria-label="Estado del sistema"
      className="mt-8 rounded-2xl border border-line bg-card p-5"
    >
      <h2 className="font-display text-2xl uppercase tracking-wide">
        Estado del sistema
      </h2>
      <div role="status" aria-live="polite" className="mt-3">
        {estado.kind === "cargando" && (
          <p className="text-muted">Revisando…</p>
        )}
        {estado.kind === "ok" && (
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <dt className="text-sm text-muted">Base de datos</dt>
              <dd className="text-xl font-bold text-emerald-400">OK</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Respuesta</dt>
              <dd
                className={`text-xl font-bold tabular-nums ${latencyColor(estado.latencyMs)}`}
              >
                {estado.latencyMs} ms
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Última revisión</dt>
              <dd className="text-xl font-bold tabular-nums">{hora(estado.at)}</dd>
            </div>
          </dl>
        )}
        {estado.kind === "caida" && (
          <div className="rounded-xl border border-flag bg-[#2a0f17] p-4 text-white">
            <p className="text-lg font-bold">
              La base no responde. Si sigue así, pasá al plan de contingencia.
            </p>
            <p className="mt-1 text-sm">Última revisión: {hora(estado.at)}</p>
            <Link
              href="/staff/contingencia"
              className="mt-3 flex min-h-12 w-fit items-center rounded-lg bg-gold px-5 font-bold text-background"
            >
              Ir al plan de contingencia
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
