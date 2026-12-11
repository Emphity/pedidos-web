"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import type {
  CartLine,
  CatalogItem,
  CheckoutDraft,
  ClientOrderView,
  OrderStatus,
} from "@/lib/types";
import { formatMoney } from "@/lib/format";
import {
  getStockAction,
  placeOrderAction,
  syncCartAction,
  trackOrdersAction,
} from "@/app/actions";
import {
  useJitteredCall,
  useLiveEvents,
  useLiveStatus,
  useLiveStock,
  type StockPush,
} from "@/components/client-utils";
import {
  CART_INIT,
  CHECKOUT_INIT,
  DRAFT_INIT,
  HELD_INIT,
  KEYS,
  ORDERS_INIT,
  STR_INIT,
  VIEW_INIT,
  isView,
  newSessionId,
  readTokenCookie,
  sanitizeCart,
  sanitizeCheckout,
  sanitizeDraft,
  sanitizeHeld,
  sanitizeOrders,
  sanitizeSession,
  sanitizeStr,
  sanitizeView,
  useHydrated,
  usePersistentState,
  writeTokenCookie,
  type Held,
  type OrderRef,
  type SheetDraft,
  type View,
} from "./storage";
import {
  cartQty,
  cartTotals,
  clampProduct,
  lineIssue,
  MAX_QTY,
  newLineId,
  remainingFor,
  sameConfig,
  wantedByProduct,
} from "./cart-utils";
import { Carta } from "./carta";
import { Carrito } from "./carrito";
import { Checkout } from "./checkout";
import { HojaProducto } from "./hoja-producto";
import { Seguimiento } from "./seguimiento";
import { TalonCompacto } from "./talon";
import { alertOrderReady, registerWorkerIfGranted } from "./avisos";
import { AyudaPedir } from "./ayuda-pedir";

const TWO_HOURS = 2 * 60 * 60 * 1000;
const isFinal = (s: OrderStatus | null) => s === "entregado" || s === "cancelado";

type Live = Record<string, ClientOrderView | null | undefined>;
type StockOverride = Record<number, { stock: number; available: boolean }>;

// Cada cuánto se renueva la reserva del carrito (vence a los 10 min en el servidor).
const HOLD_RENEW_MS = 2 * 60 * 1000;

// Solo se monta cuando hay pedidos activos: abre el canal en vivo (SSE).
function LiveBridge({ onEvent }: { onEvent: () => void }) {
  useLiveEvents(onEvent);
  return null;
}

// Stock en vivo: lo que queda de cada producto, al instante.
function StockBridge({ onStock }: { onStock: (payload?: StockPush) => void }) {
  useLiveStock(onStock);
  return null;
}

function AvisoStock({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <div
      role="alert"
      className="fixed inset-x-4 top-4 z-[55] mx-auto flex max-w-md items-start gap-3 rounded-2xl border border-flag bg-soft px-4 py-3 shadow-xl"
    >
      <p className="flex-1 text-sm font-semibold leading-snug">{text}</p>
      <button
        type="button"
        onClick={onClose}
        aria-label="Cerrar aviso"
        className="-my-2 -mr-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-xl text-muted"
      >
        ×
      </button>
    </div>
  );
}

function Esqueleto() {
  return (
    <div aria-busy="true" aria-label="Cargando la carta" className="mt-4 flex flex-col gap-3">
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className="h-24 rounded-2xl border border-line bg-card motion-safe:animate-pulse"
        />
      ))}
    </div>
  );
}

function AvisoListo({ numbers, onClose }: { numbers: number[]; onClose: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="listo-titulo"
      className="aviso-listo fixed inset-0 z-[60] flex flex-col items-center justify-center gap-4 px-6 text-center"
    >
      <p id="listo-titulo" className="font-display text-4xl uppercase">
        Tu pedido está listo
      </p>
      <p className="font-display text-[7rem] uppercase leading-none text-gold">
        Nº {numbers.join(" · ")}
      </p>
      <p className="max-w-[24ch] text-lg">Retiralo en el mostrador con ese número.</p>
      <button
        ref={ref}
        type="button"
        onClick={onClose}
        className="mt-4 min-h-14 w-full max-w-xs rounded-xl bg-gold px-4 text-lg font-bold text-background"
      >
        Ver mi pedido
      </button>
    </div>
  );
}

export function PedirApp({
  catalog,
  mesa,
  loadError,
}: {
  catalog: CatalogItem[];
  mesa: string;
  loadError: boolean;
}) {
  const hydrated = useHydrated();
  const [cart, setCart] = usePersistentState<CartLine[]>(KEYS.cart, CART_INIT, sanitizeCart);
  const [checkout, setCheckout] = usePersistentState<CheckoutDraft>(
    KEYS.checkout,
    CHECKOUT_INIT,
    sanitizeCheckout,
  );
  const [draft, setDraft] = usePersistentState<SheetDraft | null>(
    KEYS.draft,
    DRAFT_INIT,
    sanitizeDraft,
  );
  const [vs, setVs] = usePersistentState(KEYS.view, VIEW_INIT, sanitizeView);
  const [orders, setOrders] = usePersistentState<OrderRef[]>(
    KEYS.orders,
    ORDERS_INIT,
    sanitizeOrders,
  );
  const [mesaQr, setMesaQr] = usePersistentState(KEYS.mesaQr, STR_INIT, sanitizeStr);
  const [holdSession, setHoldSession] = usePersistentState(
    KEYS.holdSession,
    STR_INIT,
    sanitizeSession,
  );
  const [held, setHeld] = usePersistentState<Held>(KEYS.held, HELD_INIT, sanitizeHeld);
  const [stockOverride, setStockOverride] = useState<StockOverride>({});
  const [stockNotice, setStockNotice] = useState<string | null>(null);

  const [live, setLive] = useState<Live>({});
  const [now, setNow] = useState(() => Date.now());
  const [readyNumbers, setReadyNumbers] = useState<number[]>([]);
  const [undo, setUndo] = useState<{ line: CartLine; index: number; name: string } | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const mainRef = useRef<HTMLElement>(null);

  // La carta con el stock en vivo encima (lo que llega del servidor después de cargar).
  const liveCatalog = useMemo(
    () =>
      catalog.map((p) => {
        const o = stockOverride[p.id];
        return o ? { ...p, stock: o.stock, available: o.available } : p;
      }),
    [catalog, stockOverride],
  );
  const byId = useMemo(() => new Map(liveCatalog.map((p) => [p.id, p])), [liveCatalog]);
  const heldOf = (id: number) => held[String(id)] ?? 0;
  // Cuántas unidades más de ese producto se pueden sumar al carrito.
  const remainingOf = (p: CatalogItem) => remainingFor(p, heldOf(p.id), cartQty(cart, p.id));
  const totals = cartTotals(cart, byId);
  const cartIssues = cart.filter((l) => lineIssue(l, byId)).length;

  let view: View = vs.view;
  if ((view === "carrito" || view === "checkout") && cart.length === 0) view = "carta";

  // ---------- historial: Atrás navega entre vistas ----------
  const navigate = useCallback(
    (v: View) => {
      window.history.pushState({ v }, "");
      setVs((p) => (p.view === v ? p : { ...p, view: v }));
    },
    [setVs],
  );

  const goBack = useCallback(
    (fallback: View) => {
      if (isView(window.history.state?.v) && window.history.state.v !== "carta") {
        window.history.back();
      } else navigate(fallback);
    },
    [navigate],
  );

  const closeSheet = useCallback(() => {
    if (window.history.state?.sheet) window.history.back();
    else setDraft(null);
  }, [setDraft]);

  const openSheet = useCallback(
    (d: SheetDraft) => {
      setDraft(d);
      window.history.pushState({ v: vs.view, sheet: true }, "");
    },
    [setDraft, vs.view],
  );

  const historyReady = useRef(false);
  useEffect(() => {
    if (!hydrated || historyReady.current) return;
    historyReady.current = true;
    const s = window.history.state ?? {};
    const current = vs.view;
    if (s.v !== current) {
      window.history.replaceState({ ...s, v: "carta", sheet: undefined }, "");
      const chain: View[] =
        current === "checkout"
          ? ["carrito", "checkout"]
          : current === "carta"
            ? []
            : [current];
      for (const v of chain) window.history.pushState({ v }, "");
    }
    if (draft && !window.history.state?.sheet) {
      window.history.pushState({ v: current, sheet: true }, "");
    } else if (!draft && window.history.state?.sheet) {
      window.history.replaceState({ v: current }, "");
    }
  }, [hydrated, vs.view, draft]);

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const s = e.state as { v?: unknown; sheet?: boolean } | null;
      const v: View = isView(s?.v) ? s.v : "carta";
      setVs((p) => (p.view === v ? p : { ...p, view: v }));
      if (!s?.sheet) setDraft(null);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [setVs, setDraft]);

  // al cambiar de vista: arriba de todo y foco en el contenido
  const lastView = useRef<View | null>(null);
  useEffect(() => {
    if (!hydrated) return;
    if (lastView.current && lastView.current !== view) {
      window.scrollTo(0, 0);
      mainRef.current?.focus({ preventScroll: true });
    }
    lastView.current = view;
  }, [view, hydrated]);

  // ---------- mesa del QR ----------
  useEffect(() => {
    if (!hydrated || !mesa || mesaQr === mesa) return;
    setCheckout((c) => ({ ...c, tableLabel: mesa }));
    setMesaQr(mesa);
  }, [hydrated, mesa, mesaQr, setCheckout, setMesaQr]);

  // ---------- hoja de producto ----------
  const sheetProduct = draft ? byId.get(draft.productId) : undefined;
  useEffect(() => {
    if (hydrated && draft && !byId.has(draft.productId)) setDraft(null);
  }, [hydrated, draft, byId, setDraft]);

  // ---------- carrito ----------
  const addLine = useCallback(
    (cfg: Omit<CartLine, "lineId">, lineId?: string) => {
      setCart((prev) => {
        if (lineId && prev.some((l) => l.lineId === lineId)) {
          return prev.map((l) => (l.lineId === lineId ? { ...cfg, lineId } : l));
        }
        const same = prev.find((l) => sameConfig(l, cfg));
        if (same) {
          return prev.map((l) =>
            l.lineId === same.lineId ? { ...l, qty: Math.min(MAX_QTY, l.qty + cfg.qty) } : l,
          );
        }
        return [...prev, { ...cfg, lineId: newLineId() }];
      });
    },
    [setCart],
  );

  const noMore = (p: CatalogItem) =>
    setStockNotice(
      !p.available
        ? `${p.name} no está disponible por ahora.`
        : cartQty(cart, p.id) > 0
          ? `No quedan más ${p.name}: ya tenés en tu pedido los últimos.`
          : `${p.name} se agotó.`,
    );

  const quickAdd = (p: CatalogItem) => {
    if (remainingOf(p) <= 0) {
      noMore(p);
      return;
    }
    addLine({ productId: p.id, qty: 1, removed: [], added: [], notes: "" });
  };

  const removeLine = (lineId: string) => {
    const index = cart.findIndex((l) => l.lineId === lineId);
    if (index < 0) return;
    const line = cart[index];
    setUndo({ line, index, name: byId.get(line.productId)?.name ?? "el producto" });
    setCart((prev) => prev.filter((l) => l.lineId !== lineId));
  };

  const quickDec = (p: CatalogItem) => {
    const line = cart.find(
      (l) => l.productId === p.id && !l.removed.length && !l.added.length && !l.notes,
    );
    if (!line) return;
    if (line.qty <= 1) setCart((prev) => prev.filter((l) => l.lineId !== line.lineId));
    else setCart((prev) => prev.map((l) => (l.lineId === line.lineId ? { ...l, qty: l.qty - 1 } : l)));
  };

  const setQty = (lineId: string, qty: number) => {
    if (qty < 1) {
      removeLine(lineId);
      return;
    }
    const line = cart.find((l) => l.lineId === lineId);
    const p = line ? byId.get(line.productId) : undefined;
    if (line && p && qty > line.qty && remainingOf(p) < qty - line.qty) {
      noMore(p);
      return;
    }
    setCart((prev) => prev.map((l) => (l.lineId === lineId ? { ...l, qty } : l)));
  };

  const restoreLine = () => {
    if (!undo) return;
    const { line, index } = undo;
    setCart((prev) => {
      const next = [...prev];
      next.splice(Math.min(index, next.length), 0, line);
      return next;
    });
    setUndo(null);
  };

  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 6000);
    return () => clearTimeout(t);
  }, [undo]);

  // Máximo que se puede elegir en la hoja: lo que queda libre más lo que ya
  // ocupa la línea que se está editando.
  const sheetMax = (() => {
    if (!draft || !sheetProduct) return MAX_QTY;
    const own = draft.lineId ? (cart.find((l) => l.lineId === draft.lineId)?.qty ?? 0) : 0;
    return Math.min(MAX_QTY, remainingOf(sheetProduct) + own);
  })();

  const confirmSheet = () => {
    if (!draft) return;
    if (sheetProduct && sheetMax <= 0) {
      noMore(sheetProduct);
      closeSheet();
      return;
    }
    addLine(
      {
        productId: draft.productId,
        qty: Math.min(draft.qty, sheetMax),
        removed: draft.removed,
        added: draft.added,
        notes: draft.notes.trim(),
      },
      draft.lineId,
    );
    closeSheet();
  };

  // ---------- reservas de stock ----------
  // Lo que hay en el carrito queda reservado en la base: los demás ven que
  // queda menos y nadie puede llevarse lo que ya está en un carrito. Si
  // alguien se adelantó, el servidor da lo que queda y acá se ajusta el carrito.
  useEffect(() => {
    if (hydrated && !holdSession) setHoldSession(newSessionId());
  }, [hydrated, holdSession, setHoldSession]);

  useEffect(() => {
    if (!stockNotice) return;
    const t = setTimeout(() => setStockNotice(null), 8000);
    return () => clearTimeout(t);
  }, [stockNotice]);

  const cartRef = useRef(cart);
  const byIdRef = useRef(byId);
  const submittingRef = useRef(false);
  useEffect(() => {
    cartRef.current = cart;
    byIdRef.current = byId;
  });
  const sync = useRef({ inFlight: false, dirty: false });
  const runSyncRef = useRef<() => Promise<void>>(async () => {});

  const runSync = useCallback(async () => {
    const st = sync.current;
    if (!holdSession) return;
    if (st.inFlight || submittingRef.current) {
      st.dirty = true;
      return;
    }
    st.inFlight = true;
    const wanted = wantedByProduct(cartRef.current);
    let res: Awaited<ReturnType<typeof syncCartAction>> | null = null;
    try {
      res = await syncCartAction(holdSession, wanted);
    } catch {
      res = null; // sin conexión: se reintenta con el próximo cambio o renovación
    }
    st.inFlight = false;

    if (res?.ok) {
      const nextOverride: StockOverride = {};
      const nextHeld: Held = {};
      for (const it of res.items) {
        nextOverride[it.id] = { stock: it.stock, available: it.available };
        if (it.held > 0) nextHeld[String(it.id)] = it.held;
      }
      setStockOverride(nextOverride);
      setHeld(nextHeld);

      // Lo que pidió y no le pudieron dar (alguien se adelantó o se agotó).
      const short: { id: number; got: number; available: boolean }[] = [];
      for (const [k, want] of Object.entries(wanted)) {
        const got = nextHeld[k] ?? 0;
        if (got < want) {
          short.push({ id: Number(k), got, available: nextOverride[Number(k)]?.available ?? false });
        }
      }
      if (short.length > 0) {
        setCart((prev) => short.reduce((acc, s) => clampProduct(acc, s.id, s.got), prev));
        const name = (id: number) => byIdRef.current.get(id)?.name ?? "Un producto";
        setStockNotice(
          short
            .map((s) =>
              !s.available
                ? `${name(s.id)} ya no está disponible: lo sacamos de tu pedido.`
                : s.got > 0
                  ? `De ${name(s.id)} quedaban solo ${s.got}: te dejamos ${s.got} en el pedido.`
                  : `${name(s.id)} se agotó (alguien lo pidió antes): lo sacamos de tu pedido.`,
            )
            .join(" "),
        );
      }
    }

    if (st.dirty) {
      st.dirty = false;
      void runSyncRef.current();
    }
  }, [holdSession, setCart, setHeld]);
  useEffect(() => {
    runSyncRef.current = runSync;
  });

  // Cada cambio del carrito se reserva (con una pausa corta para juntar toques seguidos).
  const wantedKey = JSON.stringify(
    Object.entries(wantedByProduct(cart)).sort(([a], [b]) => Number(a) - Number(b)),
  );
  const hasHeld = Object.keys(held).length > 0;
  useEffect(() => {
    if (!hydrated || !holdSession) return;
    if (wantedKey === "[]" && !hasHeld) return;
    const t = setTimeout(() => void runSyncRef.current(), 300);
    return () => clearTimeout(t);
    // hasHeld no va: solo se sincroniza cuando cambia el carrito
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, holdSession, wantedKey]);

  // Mientras el carrito tenga algo, se renueva la reserva para que no venza.
  const cartEmpty = cart.length === 0;
  useEffect(() => {
    if (!hydrated || cartEmpty) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void runSyncRef.current();
    }, HOLD_RENEW_MS);
    return () => clearInterval(id);
  }, [hydrated, cartEmpty]);

  // Stock en vivo: llega con el dato; sin dato (al volver a la pestaña o
  // reconectar) se pide. Con carrito, la sincronización ya trae todo y además
  // renueva la reserva por si venció mientras el celular estaba bloqueado.
  const fetchStock = useJitteredCall(() => {
    if (cartRef.current.length > 0) {
      void runSyncRef.current();
      return;
    }
    void getStockAction()
      .then((items) => {
        if (!items) return;
        const next: StockOverride = {};
        for (const it of items) next[it.id] = { stock: it.stock, available: it.available };
        setStockOverride(next);
      })
      .catch(() => {});
  }, 600);

  const onStock = (payload?: StockPush) => {
    if (!payload) {
      fetchStock();
      return;
    }
    // Si hay una reserva en curso, su respuesta trae el dato justo.
    if (sync.current.inFlight) return;
    const next: StockOverride = {};
    for (const [id, stock, available] of payload) next[id] = { stock, available: available === 1 };
    setStockOverride(next);
  };

  // ---------- seguimiento ----------
  const ordersRef = useRef(orders);
  const liveRef = useRef(live);
  useEffect(() => {
    ordersRef.current = orders;
    liveRef.current = live;
  });

  const refresh = useCallback(async () => {
    const tokens = ordersRef.current
      .filter((o) => !isFinal(o.lastStatus) || liveRef.current[o.token] === undefined)
      .map((o) => o.token);
    if (tokens.length === 0) return;
    let res: Record<string, ClientOrderView | null>;
    try {
      res = await trackOrdersAction(tokens);
    } catch {
      return; // sin conexión: se reintenta en el próximo ciclo
    }
    setLive((prev) => ({ ...prev, ...res }));

    const stamp = Date.now();
    const fire: number[] = [];
    let changed = false;
    const next: OrderRef[] = [];
    for (const o of ordersRef.current) {
      const v = res[o.token];
      if (v === undefined) {
        next.push(o);
        continue;
      }
      if (v === null) {
        changed = true; // el pedido ya no existe
        continue;
      }
      let notified = o.notifiedReady;
      if (v.status === "listo" && !notified) {
        notified = true;
        fire.push(v.number);
      } else if (v.status !== "listo" && v.status !== "entregado") {
        notified = false;
      }
      const finalAt = isFinal(v.status) ? (o.finalAt ?? stamp) : undefined;
      if (
        o.number !== v.number ||
        o.lastStatus !== v.status ||
        o.notifiedReady !== notified ||
        o.finalAt !== finalAt
      ) {
        changed = true;
        next.push({ ...o, number: v.number, lastStatus: v.status, notifiedReady: notified, finalAt });
      } else next.push(o);
    }
    if (changed) {
      ordersRef.current = next;
      setOrders(next);
    }
    if (fire.length > 0) {
      setReadyNumbers((prev) => [...new Set([...prev, ...fire])]);
      fire.forEach((n) => void alertOrderReady(n));
    }
  }, [setOrders]);

  // al hidratar: fusionar cookie + localStorage, limpiar viejos, registrar el SW
  const merged = useRef(false);
  useEffect(() => {
    if (!hydrated || merged.current) return;
    merged.current = true;
    registerWorkerIfGranted();
    const stamp = Date.now();
    const known = new Set(orders.map((o) => o.token));
    const extra: OrderRef[] = readTokenCookie()
      .filter((t) => !known.has(t))
      .map((token) => ({
        token,
        number: 0,
        createdAt: new Date().toISOString(),
        lastStatus: null,
        notifiedReady: false,
      }));
    const kept = orders.filter((o) => !(o.finalAt && stamp - o.finalAt > TWO_HOURS));
    if (extra.length > 0 || kept.length !== orders.length) setOrders([...kept, ...extra]);
  }, [hydrated, orders, setOrders]);

  const tokenKey = orders.map((o) => o.token).join(",");
  useEffect(() => {
    if (!hydrated) return;
    writeTokenCookie(tokenKey ? tokenKey.split(",") : []);
    void refresh();
  }, [hydrated, tokenKey, refresh]);

  const anyActive = hydrated && orders.some((o) => !isFinal(o.lastStatus));
  const liveStatus = useLiveStatus();
  const isLive = liveStatus === "en_vivo";
  // con el canal en vivo el polling es solo respaldo (30 s); sin él, cada 4 s
  useEffect(() => {
    if (!anyActive) return;
    const id = setInterval(
      () => {
        if (document.visibilityState === "visible") void refresh();
      },
      isLive ? 30_000 : 4000,
    );
    return () => clearInterval(id);
  }, [anyActive, isLive, refresh]);

  // ante un evento en vivo refresca con retraso aleatorio (0-1200 ms) para no
  // pegarle al servidor todos los teléfonos a la vez
  const onLiveEvent = useJitteredCall(() => void refresh(), 1200);

  // reloj para "hace X min" y limpieza de pedidos finalizados hace más de 2 h
  useEffect(() => {
    if (!hydrated) return;
    const id = setInterval(() => {
      const stamp = Date.now();
      setNow(stamp);
      setOrders((prev) => {
        const kept = prev.filter((o) => !(o.finalAt && stamp - o.finalAt > TWO_HOURS));
        return kept.length === prev.length ? prev : kept;
      });
    }, 30000);
    return () => clearInterval(id);
  }, [hydrated, setOrders]);

  // ---------- enviar pedido ----------
  const submit = () => {
    setSubmitError(null);
    submittingRef.current = true;
    const lines = cart
      .filter((l) => !lineIssue(l, byId))
      .map(({ productId, qty, removed, added, notes }) => ({
        productId,
        qty,
        removed,
        added,
        notes,
      }));
    const table = checkout.tableLabel.trim();
    startTransition(async () => {
      try {
        const res = await placeOrderAction({
          holdSession: holdSession || undefined,
          customerName: checkout.customerName.trim(),
          tableLabel: table || undefined,
          payment: checkout.payment,
          transferName:
            checkout.payment === "transferencia" ? checkout.transferName.trim() : undefined,
          lines,
        });
        if (!res.ok) {
          setSubmitError(res.error);
          submittingRef.current = false;
          void runSyncRef.current(); // ponerse al día con lo que queda
          return;
        }
        // El pedido usó las reservas: ya no queda nada reservado.
        setHeld(HELD_INIT);
        setOrders((prev) => [
          ...prev,
          {
            token: res.token,
            number: res.number,
            createdAt: new Date().toISOString(),
            lastStatus: "pendiente_pago",
            notifiedReady: false,
          },
        ]);
        navigate("seguimiento");
        setCart([]);
        setDraft(null);
        sync.current.dirty = false;
        submittingRef.current = false;
      } catch {
        submittingRef.current = false;
        setSubmitError("No pudimos enviar el pedido. Revisá tu conexión y probá de nuevo.");
      }
    });
  };

  // ---------- render ----------
  const ordersWithView = orders.filter((o) => live[o.token]);
  const header = (
    <header className="flex items-center gap-3 pt-4">
      <Image
        src="/logo-512.png"
        alt=""
        width={40}
        height={40}
        className="rounded-full bg-white p-0.5"
      />
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted">Fiesta de Promesas</p>
        <h1 className="font-display text-2xl uppercase leading-none">Hacé tu pedido</h1>
      </div>
      {hydrated && orders.length > 0 && view !== "seguimiento" && (
        <button
          type="button"
          onClick={() => navigate("seguimiento")}
          className="min-h-12 rounded-xl border border-line bg-card px-3 text-sm font-semibold"
        >
          Mis pedidos <span className="font-mono tabular-nums text-gold">({orders.length})</span>
        </button>
      )}
      {hydrated && !loadError && <AyudaPedir />}
    </header>
  );

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pb-32">
      {header}

      <main ref={mainRef} tabIndex={-1} className="mt-4 flex-1 outline-none">
        {!hydrated ? (
          <Esqueleto />
        ) : loadError ? (
          <div role="alert" className="rounded-2xl border border-line bg-card p-6 text-center">
            <p className="font-semibold">No pudimos cargar la carta.</p>
            <p className="mt-1 text-sm text-muted">Revisá tu conexión y probá de nuevo.</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 min-h-12 rounded-xl bg-gold px-6 font-bold text-background"
            >
              Reintentar
            </button>
          </div>
        ) : view === "carta" ? (
          <>
            {ordersWithView.length > 0 && (
              <section aria-labelledby="en-curso" className="mb-5">
                <h2 id="en-curso" className="mb-2 text-sm font-semibold text-muted">
                  Tus pedidos
                </h2>
                <div className="flex flex-col gap-3">
                  {ordersWithView.map((o) => (
                    <TalonCompacto
                      key={o.token}
                      order={live[o.token]!}
                      onOpen={() => navigate("seguimiento")}
                    />
                  ))}
                </div>
              </section>
            )}
            <Carta
              catalog={liveCatalog}
              remainingOf={remainingOf}
              tab={vs.tab}
              onTab={(tab) => setVs((p) => ({ ...p, tab }))}
              cart={cart}
              onQuickAdd={quickAdd}
              onQuickDec={quickDec}
              onCustomize={(p) =>
                openSheet({ productId: p.id, removed: [], added: [], notes: "", qty: 1 })
              }
            />
          </>
        ) : view === "carrito" ? (
          <>
            <button
              type="button"
              onClick={() => goBack("carta")}
              className="mb-3 min-h-12 rounded-xl pr-3 text-sm font-semibold text-gold"
            >
              ← Volver a la carta
            </button>
            <Carrito
              lines={cart}
              byId={byId}
              remainingOf={remainingOf}
              undo={undo}
              onEdit={(l) =>
                openSheet({
                  productId: l.productId,
                  removed: l.removed,
                  added: l.added,
                  notes: l.notes,
                  qty: l.qty,
                  lineId: l.lineId,
                })
              }
              onQty={setQty}
              onRemove={removeLine}
              onUndo={restoreLine}
              onBackToMenu={() => goBack("carta")}
              onNext={() => navigate("checkout")}
            />
          </>
        ) : view === "checkout" ? (
          <>
            <button
              type="button"
              onClick={() => goBack("carrito")}
              className="mb-3 min-h-12 rounded-xl pr-3 text-sm font-semibold text-gold"
            >
              ← Volver al pedido
            </button>
            <Checkout
              draft={checkout}
              onChange={setCheckout}
              total={totals.total}
              count={totals.count}
              pending={pending}
              error={submitError}
              onSubmit={submit}
            />
          </>
        ) : (
          <>
            {anyActive && liveStatus === "sin_conexion" && (
              <p
                role="status"
                className="mb-3 rounded-xl border border-line bg-card px-4 py-3 text-sm text-muted"
              >
                Sin conexión. Tu pedido sigue en marcha; esta pantalla se actualiza sola al volver la señal.
              </p>
            )}
            <Seguimiento
              orders={orders}
              live={live}
              now={now}
              onRefresh={() => void refresh()}
              onNewOrder={() => navigate("carta")}
            />
          </>
        )}
      </main>

      {hydrated && !loadError && view === "carta" && totals.count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-background/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
          <div className="mx-auto max-w-md">
            {cartIssues > 0 && (
              <p className="mb-2 text-xs text-[#ff7a8a]">
                Hay productos de tu pedido que ya no están disponibles.
              </p>
            )}
            <button
              type="button"
              onClick={() => navigate("carrito")}
              className="flex min-h-14 w-full items-center justify-between rounded-xl bg-gold px-4 text-base font-bold text-background transition-transform active:scale-[0.98]"
            >
              <span>
                Ver pedido ·{" "}
                <span className="font-mono tabular-nums">{totals.count}</span>
              </span>
              <span className="font-mono tabular-nums">{formatMoney(totals.total)}</span>
            </button>
          </div>
        </div>
      )}

      {hydrated && view === "carta" && (
        <footer className="mt-8 text-center">
          <Link href="/" className="text-sm text-muted underline-offset-4 hover:underline">
            Volver al inicio
          </Link>
        </footer>
      )}

      {hydrated && draft && sheetProduct && (
        <HojaProducto
          key={`${draft.productId}-${draft.lineId ?? "nuevo"}`}
          product={sheetProduct}
          draft={draft}
          maxQty={sheetMax}
          onChange={setDraft}
          onClose={closeSheet}
          onConfirm={confirmSheet}
        />
      )}

      {anyActive && <LiveBridge onEvent={onLiveEvent} />}
      {hydrated && !loadError && <StockBridge onStock={onStock} />}

      {stockNotice && <AvisoStock text={stockNotice} onClose={() => setStockNotice(null)} />}

      <div aria-live="polite" className="sr-only">
        {readyNumbers.length > 0 ? `Tu pedido número ${readyNumbers.join(", ")} está listo.` : ""}
      </div>

      {readyNumbers.length > 0 && (
        <AvisoListo
          numbers={readyNumbers}
          onClose={() => {
            setReadyNumbers([]);
            if (view !== "seguimiento") navigate("seguimiento");
          }}
        />
      )}
    </div>
  );
}
