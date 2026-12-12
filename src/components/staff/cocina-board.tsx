"use client";

import Link from "next/link";
import {
  useEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  claimOrderAction,
  markReadyAction,
  releaseOrderAction,
} from "@/app/actions";
import type { StaffOrder, StaffSession } from "@/lib/types";
import { Modal } from "./modal";
import { OrderLines } from "./order-lines";
import { produccion } from "./produccion";
import { ProduccionStrip } from "./produccion-strip";
import { StaffBar } from "./staff-bar";
import { ToastProvider } from "./toast";
import { setLocalValue, useLocalValue } from "./use-local";
import { useNow } from "./use-now";
import { useRun } from "./use-run";

const NAMES_KEY = "cocina:nombres";
const MUTE_KEY = "cocina:silencio";
const MAX_NAMES = 12;

type Lists = {
  queue: StaffOrder[];
  preparing: StaffOrder[];
  ready: StaffOrder[];
};
type Change =
  | { type: "claim"; id: number; name: string }
  | { type: "release"; id: number }
  | { type: "ready"; id: number };

function reduceLists(s: Lists, c: Change): Lists {
  if (c.type === "claim") {
    const o = s.queue.find((x) => x.id === c.id);
    if (!o) return s;
    return {
      ...s,
      queue: s.queue.filter((x) => x.id !== c.id),
      preparing: [
        ...s.preparing,
        {
          ...o,
          status: "en_preparacion" as const,
          claimedBy: c.name,
          claimedAt: new Date().toISOString(),
        },
      ],
    };
  }
  if (c.type === "release") {
    const o = s.preparing.find((x) => x.id === c.id);
    if (!o) return s;
    return {
      ...s,
      preparing: s.preparing.filter((x) => x.id !== c.id),
      queue: [...s.queue, { ...o, status: "en_cola" as const, claimedBy: null }].sort(
        (a, b) => a.createdAt.localeCompare(b.createdAt),
      ),
    };
  }
  const o = s.preparing.find((x) => x.id === c.id);
  if (!o) return s;
  return {
    ...s,
    preparing: s.preparing.filter((x) => x.id !== c.id),
    ready: [{ ...o, status: "listo" as const }, ...s.ready].slice(0, 8),
  };
}

// ---------- sonido (WebAudio, requiere un gesto previo del usuario) ----------
let audioCtx: AudioContext | null = null;
function unlockAudio() {
  if (audioCtx) return;
  try {
    audioCtx = new AudioContext();
  } catch {
    audioCtx = null;
  }
}
function beep() {
  if (!audioCtx) return;
  const ctx = audioCtx;
  [880, 1175].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.18);
    gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.18 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.18 + 0.3);
    osc.connect(gain).connect(ctx.destination);
    osc.start(ctx.currentTime + i * 0.18);
    osc.stop(ctx.currentTime + i * 0.18 + 0.32);
  });
}

function subscribeFullscreen(cb: () => void) {
  document.addEventListener("fullscreenchange", cb);
  return () => document.removeEventListener("fullscreenchange", cb);
}

function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

export function CocinaBoard(props: {
  session: StaffSession;
  queue: StaffOrder[];
  preparing: StaffOrder[];
  ready: StaffOrder[];
}) {
  return (
    <ToastProvider>
      <Board {...props} />
    </ToastProvider>
  );
}

function Board({
  session,
  queue,
  preparing,
  ready,
}: {
  session: StaffSession;
  queue: StaffOrder[];
  preparing: StaffOrder[];
  ready: StaffOrder[];
}) {
  const { run, pending } = useRun();
  const now = useNow();
  const base = useMemo(
    () => ({ queue, preparing, ready }),
    [queue, preparing, ready],
  );
  const [lists, applyChange] = useOptimistic(base, reduceLists);
  const [claimTarget, setClaimTarget] = useState<StaffOrder | null>(null);

  const fullscreen = useSyncExternalStore(
    subscribeFullscreen,
    () => document.fullscreenElement !== null,
    () => false,
  );
  const muted = useLocalValue(MUTE_KEY) === "1";

  // Aviso cuando entra un pedido nuevo a "Por tomar".
  const queueColumn = useRef<HTMLElement>(null);
  const seen = useRef<Set<number> | null>(null);
  const mutedRef = useRef(muted);
  useEffect(() => {
    mutedRef.current = muted;
  });
  useEffect(() => {
    const ids = new Set(queue.map((o) => o.id));
    const prev = seen.current;
    seen.current = ids;
    if (prev && queue.some((o) => !prev.has(o.id))) {
      if (!mutedRef.current) beep();
      const el = queueColumn.current;
      if (el) {
        el.classList.remove("staff-flash");
        void el.offsetWidth;
        el.classList.add("staff-flash");
      }
    }
  }, [queue]);

  // El primer toque en la pantalla habilita el audio del navegador.
  useEffect(() => {
    window.addEventListener("pointerdown", unlockAudio, { once: true });
    window.addEventListener("keydown", unlockAudio, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
    };
  }, []);

  function claim(o: StaffOrder, name: string) {
    setClaimTarget(null);
    run({
      optimistic: () => applyChange({ type: "claim", id: o.id, name }),
      action: () => claimOrderAction(o.id, name),
      success: { message: `#${o.number} lo prepara ${name}` },
    });
  }

  function release(o: StaffOrder) {
    const name = o.claimedBy ?? "";
    run({
      optimistic: () => applyChange({ type: "release", id: o.id }),
      action: () => releaseOrderAction(o.id),
      success: {
        message: `#${o.number} volvió a Por tomar`,
        actionLabel: name ? "Deshacer" : undefined,
        onAction: name
          ? () =>
              run({
                optimistic: () =>
                  applyChange({ type: "claim", id: o.id, name }),
                action: () => claimOrderAction(o.id, name),
              })
          : undefined,
      },
    });
  }

  function markReady(o: StaffOrder) {
    run({
      optimistic: () => applyChange({ type: "ready", id: o.id }),
      action: () => markReadyAction(o.id),
      success: { message: `#${o.number} listo para entregar` },
    });
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  }

  const items = produccion([...lists.queue, ...lists.preparing]);
  const lanes = groupByCook(lists.preparing);

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <StaffBar session={session} hidden={fullscreen} />

      <div className="flex items-center justify-end gap-2 px-4 pt-2">
        <Link
          href="/cocina/tv"
          className="mr-auto flex min-h-11 items-center rounded-lg border border-line px-4 text-sm font-semibold text-muted hover:text-foreground"
        >
          Abrir vista TV
        </Link>
        <button
          type="button"
          aria-pressed={!muted}
          onClick={() => {
            unlockAudio();
            const next = !muted;
            setLocalValue(MUTE_KEY, next ? "1" : "0");
            if (!next) beep();
          }}
          className="min-h-11 rounded-lg border border-line px-4 text-sm font-semibold text-muted hover:text-foreground"
        >
          {muted ? "Sonido silenciado" : "Sonido activado"}
        </button>
        <button
          type="button"
          onClick={toggleFullscreen}
          className="min-h-11 rounded-lg border border-line px-4 text-sm font-semibold text-muted hover:text-foreground"
        >
          {fullscreen ? "Salir de pantalla completa" : "Pantalla completa"}
        </button>
      </div>

      <ProduccionStrip items={items} />

      <main className="grid min-h-0 flex-1 grid-cols-1 grid-rows-2 gap-3 p-3 lg:grid-cols-[2fr_3fr] lg:grid-rows-1">
        <Column
          title="Por tomar"
          count={lists.queue.length}
          refEl={queueColumn}
          empty="No hay pedidos por tomar. Cuando finanzas acepte un pago, aparece acá."
        >
          <Grid>
            {lists.queue.map((o, i) => (
              <Talon
                key={o.id}
                order={o}
                now={now}
                busy={pending}
                siguiente={i === 0}
                primary={{ label: "Asignar", onClick: () => setClaimTarget(o) }}
              />
            ))}
          </Grid>
        </Column>

        <Column
          title="En preparación"
          count={lists.preparing.length}
          empty="Nadie está cocinando. Asigná un pedido de la izquierda."
        >
          <div className="flex flex-col gap-4">
            {lanes.map((lane) => (
              <section
                key={lane.cook}
                aria-label={`Pedidos de ${lane.cook}`}
                className="rounded-xl bg-soft/60 p-3"
              >
                <h3 className="mb-2 flex items-center justify-between gap-3 px-1">
                  <span className="font-display text-2xl uppercase tracking-wide text-gold">
                    {lane.cook}
                  </span>
                  <span className="font-mono text-sm text-muted tabular-nums">
                    {lane.orders.length} {lane.orders.length === 1 ? "pedido" : "pedidos"}
                  </span>
                </h3>
                <Grid>
                  {lane.orders.map((o) => (
                    <Talon
                      key={o.id}
                      order={o}
                      now={now}
                      busy={pending}
                      primary={{ label: "Listo", onClick: () => markReady(o) }}
                      secondary={{ label: "Soltar", onClick: () => release(o) }}
                    />
                  ))}
                </Grid>
              </section>
            ))}
          </div>
        </Column>
      </main>

      <footer className="flex items-center gap-4 border-t border-line bg-card px-4 py-2">
        <h2 className="font-display text-2xl uppercase tracking-wide">Listos</h2>
        {lists.ready.length === 0 ? (
          <p className="text-base text-muted">Todavía no salió ninguno.</p>
        ) : (
          <ul className="flex flex-wrap gap-3">
            {lists.ready.map((o) => (
              <li
                key={o.id}
                className="rounded-lg bg-papel px-3 font-display text-2xl text-tinta"
              >
                {o.number}
              </li>
            ))}
          </ul>
        )}
      </footer>

      <Modal
        open={claimTarget !== null}
        onClose={() => setClaimTarget(null)}
        title={claimTarget ? `Asignar #${claimTarget.number}` : "Asignar pedido"}
      >
        {claimTarget && (
          <ClaimForm
            onCancel={() => setClaimTarget(null)}
            onConfirm={(name) => claim(claimTarget, name)}
          />
        )}
      </Modal>
    </div>
  );
}

function Column({
  title,
  count,
  empty,
  refEl,
  children,
}: {
  title: string;
  count: number;
  empty: string;
  refEl?: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}) {
  return (
    <section
      ref={refEl}
      aria-label={title}
      className="flex min-h-0 flex-col rounded-2xl border border-line bg-card/60"
    >
      <h2 className="flex items-center gap-3 border-b border-line px-4 py-2 font-display text-2xl uppercase tracking-wide">
        {title}
        <span className="rounded-full bg-soft px-3 font-mono text-lg tabular-nums">
          {count}
        </span>
      </h2>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {count === 0 ? (
          <p className="px-4 py-12 text-center text-lg text-muted">{empty}</p>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

function Grid({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] items-start gap-3">
      {children}
    </div>
  );
}

type Lane = { cook: string; orders: StaffOrder[] };

// Agrupa los pedidos en preparación por quién los tiene asignados (más viejo primero).
function groupByCook(orders: StaffOrder[]): Lane[] {
  const map = new Map<string, Lane>();
  const sorted = [...orders].sort(
    (a, b) => Date.parse(a.paidAt ?? a.createdAt) - Date.parse(b.paidAt ?? b.createdAt),
  );
  for (const o of sorted) {
    const cook = (o.claimedBy ?? "").trim() || "Sin nombre";
    const key = cook.toLowerCase();
    const lane = map.get(key) ?? { cook, orders: [] };
    lane.orders.push(o);
    map.set(key, lane);
  }
  return [...map.values()].sort((a, b) => a.cook.localeCompare(b.cook, "es"));
}

function Talon({
  order: o,
  now,
  busy,
  siguiente,
  primary,
  secondary,
}: {
  order: StaffOrder;
  now: number;
  busy: boolean;
  siguiente?: boolean;
  primary: { label: string; onClick: () => void };
  secondary?: { label: string; onClick: () => void };
}) {
  const since = Date.parse(o.paidAt ?? o.createdAt);
  const ms = now > 0 ? now - since : 0;
  const minutes = ms / 60000;
  const timerTone =
    minutes >= 15
      ? "bg-flag text-white"
      : minutes >= 10
        ? "bg-gold text-tinta"
        : "bg-tinta/10 text-tinta";

  return (
    <article className="talon flex flex-col px-4 py-3">
      {siguiente && (
        <p className="-mx-4 -mt-3 mb-2 bg-navy px-4 py-0.5 text-xs font-extrabold uppercase tracking-wide text-white">
          Siguiente
        </p>
      )}
      <div className="flex items-center justify-between gap-2">
        <p className="font-display text-4xl leading-none">{o.number}</p>
        <p
          aria-label="Tiempo de espera"
          className={`rounded-md px-2 py-0.5 font-mono text-lg font-bold tabular-nums ${timerTone}`}
        >
          {now > 0 ? clock(ms) : "--:--"}
        </p>
      </div>
      <p className="mt-1 truncate text-base font-semibold">
        {o.customerName}
        {o.tableLabel ? <span className="font-normal opacity-70"> · Mesa {o.tableLabel}</span> : null}
      </p>

      <div className="talon-corte my-2" />

      <OrderLines lines={o.lines} size="md" tone="paper" />

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={primary.onClick}
          className="min-h-11 flex-1 rounded-lg border-2 border-tinta bg-gold px-3 text-base font-bold text-background hover:brightness-105 disabled:opacity-40"
        >
          {primary.label}
        </button>
        {secondary && (
          <button
            type="button"
            disabled={busy}
            onClick={secondary.onClick}
            className="min-h-11 rounded-lg border-2 border-tinta/60 px-3 text-base font-bold text-tinta hover:bg-tinta/10 disabled:opacity-40"
          >
            {secondary.label}
          </button>
        )}
      </div>
    </article>
  );
}

function ClaimForm({
  onCancel,
  onConfirm,
}: {
  onCancel: () => void;
  onConfirm: (name: string) => void;
}) {
  const raw = useLocalValue(NAMES_KEY);
  const names = useMemo<string[]>(() => {
    try {
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed)
        ? parsed.filter((n): n is string => typeof n === "string")
        : [];
    } catch {
      return [];
    }
  }, [raw]);
  const [name, setName] = useState("");
  const clean = name.trim();

  function confirm() {
    if (!clean) return;
    const next = [
      clean,
      ...names.filter((n) => n.toLowerCase() !== clean.toLowerCase()),
    ].slice(0, MAX_NAMES);
    setLocalValue(NAMES_KEY, JSON.stringify(next));
    onConfirm(clean);
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        confirm();
      }}
    >
      <p className="text-muted">
        ¿Quién lo prepara? El nombre queda en el pedido y aparece en su carril.
      </p>
      {names.length > 0 && (
        <div role="group" aria-label="Cocineros recientes" className="flex flex-wrap gap-2">
          {names.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={n.toLowerCase() === clean.toLowerCase()}
              onClick={() => setName(n)}
              className={`min-h-14 rounded-xl border px-5 text-xl font-bold uppercase ${
                n.toLowerCase() === clean.toLowerCase()
                  ? "border-gold bg-gold text-background"
                  : "border-line hover:border-gold"
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      )}
      <label className="flex flex-col gap-1">
        <span className="text-sm text-muted">
          {names.length > 0 ? "O escribí otro nombre" : "Tu nombre"}
        </span>
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={24}
          autoComplete="off"
          className="min-h-14 rounded-lg border border-line bg-background px-4 text-xl outline-none focus:border-gold"
        />
      </label>
      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-12 rounded-lg border border-line px-5 font-semibold"
        >
          Volver
        </button>
        <button
          type="submit"
          disabled={!clean}
          className="min-h-12 rounded-lg bg-gold px-6 text-lg font-bold text-background disabled:opacity-40"
        >
          Asignar
        </button>
      </div>
    </form>
  );
}
