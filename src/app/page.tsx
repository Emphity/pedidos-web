import Link from "next/link";
import Image from "next/image";
import { connection } from "next/server";
import { HeroWaves } from "@/components/hero-waves";
import { AutoRefresh } from "@/components/client-utils";
import { TuPedido } from "@/components/home/tu-pedido";
import { BuffetGate } from "@/components/cliente/buffet-gate";
import { ComoFunciona } from "@/components/home/como-funciona";
import { getKitchenStatsCached as getKitchenStats, listCatalogCached as listCatalog } from "@/lib/orders";
import { formatMoney } from "@/lib/format";
import { paymentInfoIncomplete } from "@/components/cliente/pago-info";
import type { CatalogItem } from "@/lib/types";

function pedirUrl(mesa: string): string {
  return mesa ? `/pedir?mesa=${encodeURIComponent(mesa)}` : "/pedir";
}

// ---------- cocina en vivo ----------
async function CocinaEnVivo() {
  let stats: Awaited<ReturnType<typeof getKitchenStats>> | null = null;
  try {
    stats = await getKitchenStats();
  } catch {
    stats = null;
  }
  if (!stats) return null;

  const espera =
    stats.avgMinutes != null && stats.avgMinutes > 0
      ? `Los pedidos están saliendo en ~${stats.avgMinutes} min`
      : "Recién arrancamos: tu pedido sale en unos minutos";

  return (
    <section
      aria-labelledby="cocina-vivo"
      className="mx-auto w-full max-w-md px-4 pt-8 md:max-w-3xl"
    >
      <div className="rounded-2xl border border-line bg-card p-5">
        <h2 id="cocina-vivo" className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted">
          <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-gold motion-safe:animate-pulse" />
          Ahora en cocina
        </h2>
        <p className="mt-2 text-lg font-semibold">
          <span className="font-mono tabular-nums text-gold">{stats.waiting}</span> en cola ·{" "}
          <span className="font-mono tabular-nums text-gold">{stats.cooking}</span> preparándose
        </p>
        <p className="mt-1 text-base text-foreground/85">{espera}</p>

        <div className="mt-4 border-t-2 border-dashed border-line pt-4">
          <p className="text-base font-semibold">Listos para retirar</p>
          {stats.readyNow.length > 0 ? (
            <ul className="mt-2 flex flex-wrap gap-2" aria-label="Números listos para retirar">
              {stats.readyNow.map((n) => (
                <li
                  key={n}
                  className="flex min-h-12 min-w-14 items-center justify-center rounded-xl bg-gold px-3 font-display text-2xl leading-none text-navy"
                >
                  {n}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-base text-muted">Todavía no hay pedidos listos.</p>
          )}
        </div>
      </div>
    </section>
  );
}

// ---------- carta de hoy ----------
async function CartaHoy({ pedirHref }: { pedirHref: string }) {
  let catalog: CatalogItem[] = [];
  try {
    catalog = await listCatalog();
  } catch {
    return null;
  }
  const grupos = [
    { id: "comida", titulo: "Comida" },
    { id: "bebida", titulo: "Bebidas" },
  ] as const;
  if (catalog.length === 0) return null;

  return (
    <section
      aria-labelledby="carta-hoy"
      className="mx-auto w-full max-w-md px-4 pt-12 md:max-w-3xl"
    >
      <h2 id="carta-hoy" className="font-display text-4xl uppercase leading-none">
        Hoy en la carta
      </h2>
      <p className="mt-2 text-base text-muted">Tocá lo que te guste para empezar tu pedido.</p>
      <div className="mt-5 grid gap-6 md:grid-cols-2">
        {grupos.map((g) => {
          const items = catalog.filter((p) => p.category === g.id);
          if (items.length === 0) return null;
          return (
            <div key={g.id}>
              <h3 className="text-sm font-semibold uppercase tracking-wider text-gold">
                {g.titulo}
              </h3>
              <ul className="mt-2 overflow-hidden rounded-2xl border border-line bg-card">
                {items.map((p) => {
                  const agotado = !p.available || p.stock <= 0;
                  return (
                    <li key={p.id} className="border-b border-line last:border-b-0">
                      <Link
                        href={pedirHref}
                        className={`flex min-h-14 items-center justify-between gap-3 px-4 py-2.5 hover:bg-soft ${
                          agotado ? "opacity-60" : ""
                        }`}
                      >
                        <span className="min-w-0 text-base font-semibold leading-snug">
                          {p.name}
                        </span>
                        {agotado ? (
                          <span className="shrink-0 rounded-md border border-line px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-muted">
                            Agotado
                          </span>
                        ) : (
                          <span className="shrink-0 font-mono text-base font-semibold tabular-nums text-gold">
                            {formatMoney(p.price)}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ---------- preguntas frecuentes ----------
function Pregunta({ q, children }: { q: string; children: React.ReactNode }) {
  return (
    <details className="group border-b border-line last:border-b-0">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-base font-semibold marker:hidden [&::-webkit-details-marker]:hidden">
        <span>{q}</span>
        <span
          aria-hidden
          className="shrink-0 text-2xl leading-none text-gold transition-transform group-open:rotate-45"
        >
          +
        </span>
      </summary>
      <div className="px-4 pb-4 text-base leading-relaxed text-foreground/90">{children}</div>
    </details>
  );
}

function Preguntas() {
  const soloEfectivo = paymentInfoIncomplete();
  return (
    <section
      id="preguntas"
      aria-labelledby="faq"
      className="mx-auto w-full max-w-md scroll-mt-4 px-4 pt-12 md:max-w-3xl"
    >
      <h2 id="faq" className="font-display text-4xl uppercase leading-none">
        Preguntas frecuentes
      </h2>
      <div className="mt-5 overflow-hidden rounded-2xl border border-line bg-card">
        <Pregunta q="¿Cómo pago?">
          {soloEfectivo ? (
            <p>
              Hoy se paga en efectivo en la mesa de finanzas. Cuando confirmes tu pedido te damos un
              número: mostralo ahí, pagá y tu pedido pasa a cocina. Si preferís transferir,
              consultá el alias en la misma mesa.
            </p>
          ) : (
            <p>
              Podés pagar en efectivo en la mesa de finanzas (mostrando tu número) o por
              transferencia desde tu celular. Cuando se confirma el pago, tu pedido pasa a cocina.
            </p>
          )}
        </Pregunta>
        <Pregunta q="¿Qué hago si me equivoqué en el pedido?">
          <p>
            Entrá a “Mi pedido” y cancelalo mientras todavía no esté pagado; después hacé uno nuevo.
            Si ya pagaste, acercate a la mesa de finanzas y te ayudamos.
          </p>
        </Pregunta>
        <Pregunta q="¿Cómo sé que está listo?">
          <p>
            Te avisamos en el celular y tu número aparece en la TV del mostrador. Dejá esta página
            abierta para que el aviso te llegue.
          </p>
        </Pregunta>
        <Pregunta q="Perdí mi número o se me cerró la página">
          <p>
            Volvé a abrir esta página desde el mismo celular: tu pedido aparece arriba de todo. Si
            no aparece, acercate a la mesa de finanzas con tu nombre y lo buscamos.
          </p>
        </Pregunta>
        <Pregunta q="¿Puedo pedir sin celular?">
          <p>Sí. Acercate a la mesa de finanzas y hacemos tu pedido en papel.</p>
        </Pregunta>
      </div>
    </section>
  );
}

export default async function Home({ searchParams }: PageProps<"/">) {
  await connection(); // cocina y stock cambian: nunca prerenderizar
  const sp = await searchParams;
  const rawMesa = Array.isArray(sp.mesa) ? sp.mesa[0] : sp.mesa;
  const mesa = (rawMesa ?? "").trim().slice(0, 20);
  const pedirHref = pedirUrl(mesa);

  return (
    <div className="flex min-h-dvh flex-col">
      <AutoRefresh jitterMs={2500} />
      <BuffetGate mode="modal" serverNow={Date.now()} />

      <TuPedido pedirHref={pedirHref} />

      <section className="relative mt-4 overflow-hidden bg-brand text-white">
        <div className="relative z-10 mx-auto flex w-full max-w-md flex-col items-center px-4 pb-28 pt-10 text-center">
          <p className="text-base text-white/80">Batallón 11 Gral. José M. Paz</p>
          <Image
            src="/logo-512.png"
            alt="Escudo del Batallón 11 Gral. José M. Paz"
            width={88}
            height={88}
            priority
            className="mt-4 rounded-full bg-white p-1 shadow-lg"
          />
          <h1 className="mt-4 font-display text-[clamp(3.4rem,16vw,5rem)] uppercase leading-[0.92] text-white">
            Fiesta de
            <br />
            Promesas
          </h1>
          <span aria-hidden className="mt-4 h-0.5 w-14 rounded-full bg-gold" />
          <p className="mt-4 max-w-[28ch] text-lg leading-relaxed text-white/90">
            Pedí desde tu celular, sin hacer fila, y retirá con tu número.
          </p>
          {mesa && (
            <p className="mt-3 rounded-full bg-white/15 px-4 py-1.5 text-base font-semibold">
              Estás en la mesa {mesa}
            </p>
          )}
          <Link
            href={pedirHref}
            className="mt-7 flex min-h-14 w-full items-center justify-center rounded-xl bg-gold px-5 text-xl font-bold text-navy shadow-md transition-transform active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Hacer mi pedido
          </Link>
          <a
            href="#como-funciona"
            className="mt-3 flex min-h-12 items-center justify-center px-4 text-base font-semibold text-white underline underline-offset-4"
          >
            ¿Primera vez? Mirá cómo funciona
          </a>
        </div>
        <HeroWaves />
      </section>

      <main className="flex-1 pb-6">
        <CocinaEnVivo />
        <ComoFunciona pedirHref={pedirHref} />
        <CartaHoy pedirHref={pedirHref} />
        <Preguntas />
      </main>

      <footer className="mx-auto flex w-full max-w-md items-center justify-end px-4 pb-6 md:max-w-3xl">
        <Link
          href="/staff"
          className="flex min-h-12 items-center rounded-xl px-3 text-sm text-muted underline-offset-4 hover:underline"
        >
          Soy del staff
        </Link>
      </footer>
    </div>
  );
}
