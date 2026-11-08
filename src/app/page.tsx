import Link from "next/link";
import Image from "next/image";

const steps = [
  "Elegí el menú, decí tu nombre y mesa",
  "Elegí si pagás en efectivo o transferencia (se paga al retirar)",
  "Confirmá y te queda un código de retiro",
];

export default function Home() {
  return (
    <div className="flex min-h-dvh flex-col">
      <section className="relative overflow-hidden bg-brand px-4 pb-16 pt-10 text-white">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-12">
          <span className="absolute -left-8 top-2 h-8 w-[60%] -rotate-3 rounded-full bg-flag" />
          <span className="absolute -left-10 top-8 h-7 w-[75%] -rotate-2 rounded-full bg-gold" />
        </div>
        <div className="relative mx-auto flex w-full max-w-md flex-col items-center gap-3 text-center">
          <Image
            src="/logo-512.png"
            alt="Escudo del Batallón 11 Gral. José M. Paz"
            width={96}
            height={96}
            priority
            className="rounded-full bg-white p-1 shadow-lg"
          />
          <span className="rounded-full bg-gold px-3 py-1 text-xs font-bold uppercase tracking-widest text-navy">
            Fiesta de Promesas · Batallón 11
          </span>
          <h1 className="text-3xl font-bold tracking-tight">
            Pedidos de la fiesta
          </h1>
          <p className="text-sm text-white/75">
            Pedí desde la mesa y retiralo cuando te
            llama el mozo.
          </p>
          <nav className="mt-5 flex w-full flex-col gap-3">
            <Link
              href="/pedir"
              className="rounded-xl bg-gold px-5 py-4 text-center text-lg font-bold text-navy shadow-md"
            >
              Hacer un pedido
            </Link>
            <Link
              href="/mozo"
              className="rounded-xl border border-white/40 bg-white/10 px-5 py-3.5 text-center text-base font-semibold text-white"
            >
              Panel de mozos
            </Link>
          </nav>
        </div>
      </section>

      <section className="mx-auto w-full max-w-md px-4 py-8">
        <div className="rounded-xl border border-line bg-card p-4 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-navy">
            Cómo funciona
          </h2>
          <ol className="mt-3 flex flex-col gap-3">
            {steps.map((step, index) => (
              <li key={step} className="flex items-start gap-3 text-sm text-muted">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">
                  {index + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
        </div>
        <p className="mt-6 text-center text-xs text-muted">
          Demo para la fiesta: El stock de la
          demo es de prueba.
        </p>
      </section>
    </div>
  );
}
