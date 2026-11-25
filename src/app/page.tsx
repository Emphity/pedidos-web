import Link from "next/link";
import Image from "next/image";
import { HeroWaves } from "@/components/hero-waves";

const steps = [
  {
    title: "Pedí",
    text: "Elegí tu comida y bebida, sacá o sumá ingredientes y confirmá desde el celular.",
  },
  {
    title: "Pagá",
    text: "Por transferencia o en efectivo en la mesa de finanzas.",
  },
  {
    title: "Retirá",
    text: "Te avisamos en tu celular cuando tu número esté listo en el mostrador.",
  },
];

export default function Home() {
  return (
    <div className="flex min-h-dvh flex-col">
      <section className="relative overflow-hidden bg-brand text-white">
        <div className="relative z-10 mx-auto flex w-full max-w-md flex-col items-center px-4 pb-28 pt-10 text-center">
          <p className="text-sm text-white/75">Batallón 11 Gral. José M. Paz</p>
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
          <p className="mt-4 max-w-[26ch] text-[15px] leading-relaxed text-white/85">
            Pedí desde tu celular y retirá con tu número.
          </p>
          <Link
            href="/pedir"
            className="mt-7 flex min-h-14 w-full items-center justify-center rounded-xl bg-gold px-5 text-lg font-bold text-navy shadow-md transition-transform active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Hacer mi pedido
          </Link>
        </div>
        <HeroWaves />
      </section>

      <main className="mx-auto w-full max-w-md flex-1 px-4 pb-8 pt-9">
        <h2 className="text-base font-semibold text-ink">Cómo funciona</h2>
        <ol className="mt-5">
          {steps.map((step, index) => (
            <li key={step.title} className="relative flex gap-4 pb-7 last:pb-0">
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
                <p className="mt-0.5 text-sm leading-relaxed text-muted">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </main>

      <footer className="mx-auto flex w-full max-w-md items-center justify-end px-4 pb-6">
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
