import Link from "next/link";
import Image from "next/image";

const steps = [
  {
    title: "Pedí",
    text: "Elegí tu degustación y confirmá el pedido desde el celular.",
  },
  {
    title: "Pagá",
    text: "Por transferencia (mandando el comprobante) o en el mostrador.",
  },
  {
    title: "Retirá",
    text: "Te avisamos acá cuando esté listo — las bebidas se retiran cuando quieras.",
  },
];

// Ondas de bandera: el patrón se repite cada 360 unidades y sobra un
// período extra (hasta 1800) para que el drift infinito no deje huecos.
function HeroWaves() {
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute inset-x-0 bottom-0 h-16 w-full sm:h-20"
      viewBox="0 0 1440 120"
      preserveAspectRatio="none"
    >
      <path
        d="M0 58 C120 22 240 94 360 58 C480 22 600 94 720 58 C840 22 960 94 1080 58 C1200 22 1320 94 1440 58 C1560 22 1680 94 1800 58 L1800 120 L0 120 Z"
        fill="#ffffff"
        opacity="0.07"
      />
      <path
        className="wave-drift-slow"
        d="M0 70 C120 30 240 110 360 70 C480 30 600 110 720 70 C840 30 960 110 1080 70 C1200 30 1320 110 1440 70 C1560 30 1680 110 1800 70 L1800 120 L0 120 Z"
        fill="#e8112d"
        opacity="0.85"
      />
      <path
        className="wave-drift"
        d="M0 88 C120 56 240 120 360 88 C480 56 600 120 720 88 C840 56 960 120 1080 88 C1200 56 1320 120 1440 88 C1560 56 1680 120 1800 88 L1800 120 L0 120 Z"
        fill="#ffc61a"
      />
    </svg>
  );
}

export default function Home() {
  return (
    <div className="flex min-h-dvh flex-col">
      <section className="relative overflow-hidden bg-brand text-white">
        <div className="relative z-10 mx-auto flex w-full max-w-md items-start justify-between gap-3 px-4 pt-5">
          <p className="pt-1 text-sm text-white/75">
            Batallón 11 Gral. José M. Paz
          </p>
          <Link
            href="/mozo"
            aria-label="Panel de mozos"
            title="Panel de mozos"
            className="rounded-full p-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          >
            <Image
              src="/shovel_4281091.png"
              alt=""
              width={40}
              height={40}
              className="h-10 w-10 opacity-90 transition-opacity hover:opacity-100"
            />
          </Link>
        </div>

        <div className="relative z-10 mx-auto flex w-full max-w-md flex-col items-center px-4 pb-28 pt-6 text-center">
          <Image
            src="/logo-512.png"
            alt="Escudo del Batallón 11 Gral. José M. Paz"
            width={88}
            height={88}
            priority
            className="rounded-full bg-white p-1 shadow-lg"
          />
          <h1 className="mt-4 font-display text-[clamp(3.4rem,16vw,5rem)] uppercase leading-[0.92] text-white">
            Fiesta de
            <br />
            Promesas
          </h1>
          <span aria-hidden className="mt-4 h-0.5 w-14 rounded-full bg-gold" />
          <p className="mt-4 max-w-[26ch] text-[15px] leading-relaxed text-white/80">
            Pedí comida y bebida desde el celular y retirás con tu código.
          </p>
          <Link
            href="/pedir"
            className="mt-7 w-full rounded-xl bg-gold px-5 py-4 text-lg font-bold text-navy shadow-md transition-transform active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Hacer un pedido
          </Link>
        </div>

        <HeroWaves />
      </section>

      <main className="mx-auto w-full max-w-md flex-1 px-4 pb-12 pt-9">
        <h2 className="text-base font-semibold text-ink">Cómo funciona</h2>
        <ol className="mt-5">
          {steps.map((step, index) => (
            <li
              key={step.title}
              className="relative flex gap-4 pb-7 last:pb-0"
            >
              {index < steps.length - 1 && (
                <span
                  aria-hidden
                  className="absolute bottom-0 left-[13px] top-8 w-px bg-line"
                />
              )}
              <span
                aria-hidden
                className="relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gold text-xs font-bold text-navy"
              >
                {index + 1}
              </span>
              <div className="pt-0.5">
                <h3 className="font-semibold text-ink">{step.title}</h3>
                <p className="mt-0.5 text-sm leading-relaxed text-muted">
                  {step.text}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </main>

      <footer className="mx-auto w-full max-w-md px-4 pb-8">
        <p className="text-xs text-muted">
          Demo para la fiesta: stock de prueba.
        </p>
      </footer>
    </div>
  );
}
