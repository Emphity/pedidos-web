"use client";

import Image from "next/image";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useLiveStatus, type LiveStatus } from "@/components/client-utils";
import type { StaffOrder } from "@/lib/types";
import { produccion } from "./produccion";
import { ProduccionStrip } from "./produccion-strip";
import { useNow } from "./use-now";

// ---------- umbrales de espera (minutos desde paidAt ?? createdAt) ----------
const DELAY_MIN = 8; // desde acá: DEMORADO (dorado)
const LATE_MIN = 12; // desde acá: ATRASADO (rojo, pulso lento)
const MAX_LISTOS = 6;
const ARRIVAL_MS = 8000; // cuánto se destaca un pedido nuevo

// ---------- medidas (vw) ----------
const PAD = 1.2;
const GAP = 1;
const HEADER_H = 4.4;
const COL_HEAD_H = 3.6;
const BODY_PAD = 0.8;
const S_MAX = 2.3; // tamaño base de texto del ticket (vw)
const S_MIN = 1.6;
const S_STEP = 0.1;
const COL_FR = [0.34, 0.46, 0.2] as const; // por tomar / en preparación / listos
const TICKET_GAP = 0.45; // em entre tickets
const COL_GAP = 0.6; // em entre columnas internas

// Pasos de densidad, de más grande a más chico; a igual tamaño prueba 1 y 2 columnas.
const STEPS: { s: number; cols: 1 | 2 }[] = [];
for (let s = S_MAX; s >= S_MIN - 1e-6; s -= S_STEP) {
  STEPS.push({ s: Math.round(s * 100) / 100, cols: 1 });
  STEPS.push({ s: Math.round(s * 100) / 100, cols: 2 });
}

type Tone = "normal" | "demorado" | "atrasado";

function toneFor(minutes: number): Tone {
  if (minutes >= LATE_MIN) return "atrasado";
  if (minutes >= DELAY_MIN) return "demorado";
  return "normal";
}

function waitSince(o: StaffOrder): number {
  return Date.parse(o.paidAt ?? o.createdAt);
}

function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// ---------- sonido (WebAudio, requiere un gesto del usuario) ----------
let audioCtx: AudioContext | null = null;
function unlockAudio() {
  if (!audioCtx) {
    try {
      audioCtx = new AudioContext();
    } catch {
      audioCtx = null;
    }
  }
  if (audioCtx?.state === "suspended") void audioCtx.resume();
}
function beep() {
  if (!audioCtx) return;
  const ctx = audioCtx;
  [880, 1175, 880].forEach((freq, i) => {
    const t = ctx.currentTime + i * 0.2;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.34);
  });
}

// ---------- ajuste por medición ----------
// Renderiza con el tamaño más grande y, si el contenedor desborda, baja de a un
// paso: 1) tamaño / columnas, 2) pasa los tickets más nuevos a fila compacta,
// 3) recién ahí oculta los más nuevos ("+N más: números").
// Todo ocurre en useLayoutEffect, antes de pintar, así que no hay parpadeo.
function useFit(
  ref: RefObject<HTMLDivElement | null>,
  key: string,
  maxN: number,
) {
  const [box, setBox] = useState("");
  const fullKey = `${key}|${box}`;
  const [st, setSt] = useState({
    key: fullKey,
    idx: 0,
    compact: 0,
    drop: 0,
    ready: false,
  });
  let cur = st;
  if (st.key !== fullKey) {
    cur = { key: fullKey, idx: 0, compact: 0, drop: 0, ready: st.ready };
    setSt(cur);
  }

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.scrollHeight > el.clientHeight + 1) {
      if (cur.idx < STEPS.length - 1) {
        setSt({ ...cur, idx: cur.idx + 1 }); // eslint-disable-line react-hooks/set-state-in-effect
        return;
      }
      if (cur.compact < maxN) {
        setSt({ ...cur, compact: cur.compact + 1 });
        return;
      }
      if (cur.drop < maxN) {
        setSt({ ...cur, drop: cur.drop + 1 });
        return;
      }
    }
    if (!cur.ready) setSt({ ...cur, ready: true });
  }, [cur, maxN, ref]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setBox(`${Math.round(el.clientWidth)}x${Math.round(el.clientHeight)}`),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);

  return {
    ...STEPS[cur.idx],
    compact: cur.compact,
    drop: cur.drop,
    ready: cur.ready,
  };
}

type Lane = { cook: string; orders: StaffOrder[] };
// Carril ya repartido: tickets completos, filas compactas y total real del carril.
type Shown = { cook: string; total: number; full: StaffOrder[]; compact: StaffOrder[] };

function groupLanes(orders: StaffOrder[]): Lane[] {
  const map = new Map<string, Lane>();
  for (const o of orders) {
    const cook = (o.claimedBy ?? "Sin nombre").trim() || "Sin nombre";
    const key = cook.toLowerCase();
    const lane = map.get(key) ?? { cook, orders: [] };
    lane.orders.push(o);
    map.set(key, lane);
  }
  return [...map.values()];
}

const newest = (os: StaffOrder[]) => waitSince(os[os.length - 1]);

// Reparte los pedidos de cada carril: los más nuevos pasan a compacto (cada carril
// conserva al menos 1 completo) y, si hace falta, se ocultan (los compactos primero).
function arrange(lanes: Lane[], compact: number, drop: number) {
  const out: Shown[] = lanes.map((l) => ({
    cook: l.cook,
    total: l.orders.length,
    full: [...l.orders],
    compact: [],
  }));
  const hidden: StaffOrder[] = [];
  for (let i = 0; i < compact; i++) {
    let pick: Shown | null = null;
    for (const l of out) {
      if (l.full.length < 2) continue;
      if (
        !pick ||
        l.full.length > pick.full.length ||
        (l.full.length === pick.full.length && newest(l.full) > newest(pick.full))
      )
        pick = l;
    }
    if (pick) pick.compact.unshift(pick.full.pop()!);
  }
  for (let i = 0; i < drop; i++) {
    let pick: Shown | null = null;
    for (const l of out) {
      if (l.compact.length < 1) continue;
      if (
        !pick ||
        l.compact.length > pick.compact.length ||
        (l.compact.length === pick.compact.length &&
          newest(l.compact) > newest(pick.compact))
      )
        pick = l;
    }
    if (pick) hidden.push(pick.compact.pop()!);
  }
  hidden.sort((a, b) => waitSince(a) - waitSince(b));
  return { lanes: out, hidden };
}

// Reparte carriles en columnas equilibrando por cantidad de pedidos.
function splitLanes(lanes: Shown[], cols: number): Shown[][] {
  const out: Shown[][] = Array.from({ length: cols }, () => []);
  const load = Array.from({ length: cols }, () => 0);
  for (const l of lanes) {
    let k = 0;
    for (let c = 1; c < cols; c++) if (load[c] < load[k]) k = c;
    out[k].push(l);
    load[k] += l.full.length * 3 + l.compact.length + 1;
  }
  return out.filter((c) => c.length > 0);
}

// ---------- componente ----------
export function CocinaTv({
  queue,
  preparing,
  ready,
}: {
  queue: StaffOrder[];
  preparing: StaffOrder[];
  ready: StaffOrder[];
}) {
  const now = useNow();
  const live = useLiveStatus();
  const [activado, setActivado] = useState(false);

  // Más viejo primero (espera medida desde que se pagó).
  const queueSorted = useMemo(
    () => [...queue].sort((a, b) => waitSince(a) - waitSince(b)),
    [queue],
  );
  const prepSorted = useMemo(
    () => [...preparing].sort((a, b) => waitSince(a) - waitSince(b)),
    [preparing],
  );
  const items = useMemo(() => produccion([...queue, ...preparing]), [queue, preparing]);
  const toneKey = (o: StaffOrder) =>
    `${o.id}${now > 0 ? toneFor((now - waitSince(o)) / 60000)[0] : ""}`;

  const qBody = useRef<HTMLDivElement>(null);
  const qLanes = useMemo(
    () => (queueSorted.length ? [{ cook: "", orders: queueSorted }] : []),
    [queueSorted],
  );
  const qFit = useFit(
    qBody,
    queueSorted.map(toneKey).join(","),
    Math.max(0, queueSorted.length - 1),
  );
  const qArr = arrange(qLanes, qFit.compact, qFit.drop);

  const pBody = useRef<HTMLDivElement>(null);
  const allLanes = useMemo(() => groupLanes(prepSorted), [prepSorted]);
  const pFit = useFit(
    pBody,
    prepSorted.map(toneKey).join(","),
    allLanes.reduce((a, l) => a + l.orders.length - 1, 0),
  );
  const pArr = arrange(allLanes, pFit.compact, pFit.drop);
  const pCols = pArr.lanes.length > 1 ? splitLanes(pArr.lanes, pFit.cols) : [pArr.lanes];

  // Pedidos nuevos en "Por tomar": se anotan durante el render (sin efecto) y se
  // destacan unos segundos; el aviso sonoro va aparte, en un efecto.
  const queueKey = queue.map((o) => o.id).join(",");
  const [prevKey, setPrevKey] = useState<string | null>(null);
  const [arrivals, setArrivals] = useState<Record<number, number>>({});
  if (prevKey !== queueKey) {
    setPrevKey(queueKey);
    if (prevKey !== null) {
      const before = new Set(prevKey.split(","));
      const fresh = queue.filter((o) => !before.has(String(o.id)));
      if (fresh.length > 0) {
        setArrivals((a) => ({
          ...a,
          ...Object.fromEntries(fresh.map((o) => [o.id, now])),
        }));
      }
    }
  }

  const seen = useRef<Set<number> | null>(null);
  useEffect(() => {
    const ids = new Set(queue.map((o) => o.id));
    const prev = seen.current;
    seen.current = ids;
    if (prev && queue.some((o) => !prev.has(o.id))) beep();
  }, [queue]);

  // Cualquier toque o tecla habilita el audio; el botón además pasa a pantalla completa.
  useEffect(() => {
    window.addEventListener("pointerdown", unlockAudio, { once: true });
    window.addEventListener("keydown", unlockAudio, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
    };
  }, []);

  function activar() {
    unlockAudio();
    beep();
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    }
    setActivado(true);
  }

  const isFresh = (id: number) =>
    now > 0 && arrivals[id] !== undefined && now - arrivals[id] < ARRIVAL_MS;

  const listosHora =
    now > 0
      ? ready.filter((o) => o.readyAt && now - Date.parse(o.readyAt) < 3_600_000).length
      : 0;
  const hora =
    now > 0
      ? new Date(now).toLocaleTimeString("es-AR", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        })
      : "--:--";
  const shownReady = ready.slice(0, MAX_LISTOS);

  return (
    <div
      className="flex h-dvh flex-col overflow-hidden"
      style={
        {
          padding: `${PAD}vw`,
          gap: `${GAP}vw`,
        } as React.CSSProperties
      }
    >
      <header
        className="flex shrink-0 items-center gap-[1.5vw]"
        style={{ height: `${HEADER_H}vw` }}
      >
        <Image
          src="/logo-512.png"
          alt=""
          width={72}
          height={72}
          priority
          className="rounded-full bg-navy p-[0.2vw]"
          style={{ height: `${HEADER_H - 0.6}vw`, width: `${HEADER_H - 0.6}vw` }}
        />
        <h1 className="font-display text-[3.4vw] uppercase leading-none tracking-wide">
          Cocina
        </h1>
        <div className="ml-[1vw] flex items-center gap-[1vw]">
          <Counter label="Por tomar" value={queue.length} tone="gold" />
          <Counter label="En preparación" value={preparing.length} tone="white" />
          <Counter label="Listos (1 h)" value={listosHora} tone="muted" />
        </div>
        <div className="ml-auto flex items-center gap-[2vw]">
          <LiveBadge status={live} />
          <p className="font-mono text-[3.4vw] font-bold leading-none tabular-nums">
            {hora}
          </p>
        </div>
      </header>

      <ProduccionStrip items={items} variant="tv" />

      <main
        className="grid min-h-0 flex-1"
        style={{
          gridTemplateColumns: COL_FR.map((f) => `${f}fr`).join(" "),
          gap: `${GAP}vw`,
        }}
      >
        <Column title="Por tomar" count={queue.length} accent bodyRef={qBody} ready={qFit.ready}>
          {queueSorted.length === 0 ? (
            <Vacio>Sin pedidos por tomar.</Vacio>
          ) : (
            <>
              <Pile
                lane={qArr.lanes[0]}
                s={qFit.s}
                cols={qFit.cols}
                now={now}
                primero
                isFresh={isFresh}
              />
              <Mas hidden={qArr.hidden} />
            </>
          )}
        </Column>

        <Column title="En preparación" count={preparing.length} bodyRef={pBody} ready={pFit.ready}>
          {prepSorted.length === 0 ? (
            <Vacio>Nadie está cocinando todavía.</Vacio>
          ) : (
            <>
              <div className="flex items-start" style={{ gap: `${COL_GAP * pFit.s}vw` }}>
                {pCols.map((lanes, c) => (
                  <div
                    key={c}
                    className="flex min-w-0 flex-1 flex-col"
                    style={{ gap: `${0.7 * pFit.s}vw` }}
                  >
                    {lanes.map((lane) => (
                      <LaneView
                        key={lane.cook}
                        lane={lane}
                        s={pFit.s}
                        now={now}
                        innerCols={pCols.length === 1 ? pFit.cols : 1}
                      />
                    ))}
                  </div>
                ))}
              </div>
              <Mas hidden={pArr.hidden} />
            </>
          )}
        </Column>

        <Column title="Listos" count={ready.length} muted ready>
          {shownReady.length === 0 ? (
            <Vacio>Todavía no salió ninguno.</Vacio>
          ) : (
            <ul className="flex flex-col gap-[0.5vw]">
              {shownReady.map((o, i) => (
                <li
                  key={o.id}
                  className="flex items-center gap-[1vw] rounded-[0.6vw] bg-papel px-[1vw] py-[0.4vw] text-tinta"
                  style={{ opacity: 1 - i * 0.12 }}
                >
                  <span className="font-display text-[4vw] leading-none">
                    {o.number}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[2vw] font-bold">
                    {o.customerName}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Column>
      </main>

      {!activado && (
        <button
          type="button"
          onClick={activar}
          className="fixed bottom-[0.5vw] right-[0.5vw] rounded-md border border-line bg-background/80 px-[0.8vw] py-[0.3vw] text-[1vw] text-muted opacity-40 hover:opacity-100 focus-visible:opacity-100"
        >
          Activar sonido / pantalla completa
        </button>
      )}
    </div>
  );
}

function Counter({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "gold" | "white" | "muted";
}) {
  const color =
    tone === "gold" ? "text-gold" : tone === "white" ? "text-foreground" : "text-muted";
  return (
    <p className="flex items-baseline gap-[0.5vw] text-[1.6vw] font-semibold text-muted">
      {label}
      <span className={`font-display text-[3vw] leading-none tabular-nums ${color}`}>
        {value}
      </span>
    </p>
  );
}

function LiveBadge({ status }: { status: LiveStatus }) {
  const map = {
    en_vivo: { dot: "bg-emerald-400", text: "En vivo" },
    conectando: { dot: "bg-gold", text: "Conectando…" },
    sin_conexion: { dot: "bg-flag", text: "Sin conexión" },
  } as const;
  const m = map[status];
  return (
    <p
      role="status"
      className={`flex items-center gap-[0.6vw] text-[1.6vw] font-bold ${
        status === "sin_conexion" ? "text-flag" : "text-muted"
      }`}
    >
      <span className={`size-[1.2vw] rounded-full ${m.dot}`} />
      {m.text}
    </p>
  );
}

function Column({
  title,
  count,
  accent,
  muted,
  bodyRef,
  ready,
  children,
}: {
  title: string;
  count: number;
  accent?: boolean;
  muted?: boolean;
  bodyRef?: RefObject<HTMLDivElement | null>;
  ready: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[1vw] border border-line bg-card/60"
    >
      <h2
        className={`flex shrink-0 items-center gap-[1vw] border-b border-line px-[1vw] font-display text-[2.4vw] uppercase tracking-wide ${
          accent ? "text-gold" : muted ? "text-muted" : ""
        }`}
        style={{ height: `${COL_HEAD_H}vw` }}
      >
        {title}
        <span className="rounded-full bg-soft px-[0.9vw] font-mono text-[1.8vw] tabular-nums text-foreground">
          {count}
        </span>
      </h2>
      <div
        ref={bodyRef}
        className="min-h-0 flex-1 overflow-hidden"
        style={{ padding: `${BODY_PAD}vw`, visibility: ready ? "visible" : "hidden" }}
      >
        {children}
      </div>
    </section>
  );
}

function Vacio({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-[1vw] pt-[4vw] text-center text-[2vw] text-muted">{children}</p>
  );
}

function Mas({ hidden }: { hidden: StaffOrder[] }) {
  if (hidden.length === 0) return null;
  return (
    <p className="mt-[0.5vw] rounded-[0.5vw] bg-soft px-[0.6vw] py-[0.3vw] text-center text-[1.8vw] font-bold leading-tight text-gold">
      +{hidden.length} más: {hidden.map((o) => o.number).join(" · ")}
    </p>
  );
}

// Tickets completos (grilla) y, debajo, los que no entran como filas compactas.
function Pile({
  lane,
  s,
  cols,
  now,
  primero,
  isFresh,
}: {
  lane: Shown;
  s: number;
  cols: number;
  now: number;
  primero?: boolean;
  isFresh?: (id: number) => boolean;
}) {
  return (
    <>
      <div
        className="grid items-start"
        style={{
          // Nunca más columnas que tickets completos: uno solo a media columna
          // queda angosto, el texto se parte y ocupa el doble de alto.
          gridTemplateColumns: `repeat(${Math.max(1, Math.min(cols, lane.full.length))}, minmax(0, 1fr))`,
          gap: `${TICKET_GAP * s}vw ${COL_GAP * s}vw`,
        }}
      >
        {lane.full.map((o, i) => (
          <Ticket
            key={o.id}
            order={o}
            s={s}
            now={now}
            siguiente={primero && i === 0}
            nuevo={isFresh?.(o.id)}
          />
        ))}
      </div>
      {lane.compact.length > 0 && (
        <div
          className="flex flex-col"
          style={{ gap: `${0.3 * s}vw`, marginTop: `${TICKET_GAP * s}vw` }}
        >
          {lane.compact.map((o) => (
            <CompactRow key={o.id} order={o} s={s} now={now} nuevo={isFresh?.(o.id)} />
          ))}
        </div>
      )}
    </>
  );
}

function CompactRow({
  order: o,
  s,
  now,
  nuevo,
}: {
  order: StaffOrder;
  s: number;
  now: number;
  nuevo?: boolean;
}) {
  const ms = now > 0 ? now - waitSince(o) : 0;
  const tone = toneFor(ms / 60000);
  const row =
    tone === "atrasado"
      ? "bg-flag text-white tv-atrasado"
      : tone === "demorado"
        ? "bg-gold text-tinta"
        : "bg-papel text-tinta";
  const timer =
    tone === "normal" ? "bg-tinta/10" : "bg-black/20";
  const resumen = o.lines.map((l) => `${l.qty}× ${l.productName}`).join(" · ");
  const conMods = o.lines.some(
    (l) => l.removed.length > 0 || l.added.length > 0 || l.notes,
  );
  return (
    <div
      className={`flex items-center gap-[0.5em] whitespace-nowrap rounded-[0.3em] px-[0.5em] py-[0.15em] ${row} ${nuevo ? "tv-nuevo" : ""}`}
      style={{ fontSize: `${s}vw` }}
    >
      <span className="font-display text-[1.5em] leading-none">{o.number}</span>
      <span className="shrink-0 font-bold">{o.customerName}</span>
      <span className="min-w-0 flex-1 truncate font-semibold opacity-90">
        {resumen}
      </span>
      {conMods && (
        <span className="shrink-0 rounded-[0.2em] bg-black/25 px-[0.3em] text-[0.7em] font-extrabold">
          MODIF.
        </span>
      )}
      <span
        aria-label="Tiempo de espera"
        className={`shrink-0 rounded-[0.2em] px-[0.3em] font-mono font-bold tabular-nums ${timer}`}
      >
        {now > 0 ? clock(ms) : "--:--"}
      </span>
    </div>
  );
}

function LaneView({
  lane,
  s,
  now,
  innerCols,
}: {
  lane: Shown;
  s: number;
  now: number;
  innerCols: number;
}) {
  return (
    <section
      aria-label={`Cocina de ${lane.cook}`}
      className="rounded-[0.6vw] bg-soft/70 pb-[0.4vw]"
    >
      <h3
        className="flex items-center justify-between gap-[0.5em] px-[0.5em] font-display uppercase tracking-wide text-gold"
        style={{ fontSize: `${s}vw`, height: "2.4em", lineHeight: "2.4em" }}
      >
        <span className="min-w-0 truncate text-[1.5em]">{lane.cook}</span>
        <span className="shrink-0 font-mono text-[0.9em] text-foreground">
          {lane.total} {lane.total === 1 ? "pedido" : "pedidos"}
        </span>
      </h3>
      <div className="px-[0.4vw]">
        <Pile lane={lane} s={s} cols={innerCols} now={now} />
      </div>
    </section>
  );
}

const TONE_STYLE: Record<Tone, string> = {
  normal: "border-transparent",
  demorado: "border-gold",
  atrasado: "border-flag tv-atrasado",
};

function Ticket({
  order: o,
  s,
  now,
  siguiente,
  nuevo,
}: {
  order: StaffOrder;
  s: number;
  now: number;
  siguiente?: boolean;
  nuevo?: boolean;
}) {
  const ms = now > 0 ? now - waitSince(o) : 0;
  const tone = toneFor(ms / 60000);
  // Manda el estado de espera; "SIGUIENTE" va aparte como marca chica.
  const stateLabel =
    tone === "atrasado" ? "ATRASADO" : tone === "demorado" ? "DEMORADO" : null;
  const label = stateLabel ?? (nuevo ? "NUEVO" : siguiente ? "SIGUIENTE" : "");
  const marca = siguiente && label !== "SIGUIENTE";
  const bannerTone =
    tone === "atrasado"
      ? "bg-flag text-white"
      : tone === "demorado"
        ? "bg-gold text-tinta"
        : "bg-navy text-white";
  const timerTone =
    tone === "atrasado"
      ? "bg-flag text-white"
      : tone === "demorado"
        ? "bg-gold text-tinta"
        : "bg-tinta/10 text-tinta";

  return (
    <article
      className={`talon border-[0.18em] ${TONE_STYLE[tone]} ${nuevo ? "tv-nuevo" : ""}`}
      style={{ fontSize: `${s}vw`, padding: "0.55em 0.7em" }}
    >
      <div
        className={`-mx-[0.7em] -mt-[0.55em] mb-[0.2em] flex flex-wrap items-center justify-between gap-x-[0.6em] px-[0.7em] text-[0.8em] font-extrabold uppercase leading-[1.7] tracking-wide ${
          label ? bannerTone : "bg-transparent"
        }`}
        style={{ minHeight: "1.35em" }}
        aria-hidden={label ? undefined : true}
      >
        <span>{label || "\u00a0"}</span>
        {marca && (
          <span className="rounded-[0.2em] bg-white/90 px-[0.4em] leading-[1.4] text-tinta">
            SIGUIENTE
          </span>
        )}
      </div>
      {/* Número y reloj en una fila; el nombre abajo, con todo el ancho: en
          columnas angostas no se aplasta ni se corta letra por letra. */}
      <div className="flex items-center justify-between gap-[0.5em]">
        <p className="font-display text-[2.8em] leading-none">{o.number}</p>
        <p
          aria-label="Tiempo de espera"
          className={`shrink-0 rounded-[0.2em] px-[0.3em] font-mono text-[1.25em] font-bold leading-tight tabular-nums ${timerTone}`}
        >
          {now > 0 ? clock(ms) : "--:--"}
        </p>
      </div>
      <p className="mt-[0.15em] font-bold leading-tight">
        {o.customerName}
        {o.tableLabel && (
          <span className="ml-[0.4em] text-[0.8em] font-semibold opacity-70">
            · Mesa {o.tableLabel}
          </span>
        )}
      </p>
      <div className="talon-corte my-[0.4em]" />
      <ul className="flex flex-col gap-[0.3em]">
        {o.lines.map((l) => (
          <li key={l.id} className="leading-[1.15]">
            <p className="font-bold">
              <span className="font-mono tabular-nums">{l.qty}×</span>{" "}
              {l.productName}
            </p>
            {l.removed.length > 0 && (
              <p className="text-[0.95em] font-extrabold uppercase leading-[1.1] text-flag">
                SIN {l.removed.join(", ")}
              </p>
            )}
            {l.added.length > 0 && (
              <p className="w-fit rounded-[0.15em] bg-gold px-[0.3em] text-[0.95em] font-extrabold uppercase leading-[1.2] text-tinta">
                + {l.added.join(", ")}
              </p>
            )}
            {l.notes && (
              <p className="text-[0.95em] font-semibold italic leading-[1.1]">
                “{l.notes}”
              </p>
            )}
          </li>
        ))}
      </ul>
    </article>
  );
}
