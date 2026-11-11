import Link from "next/link";
import Image from "next/image";

const steps = [
  "Elegí tu degustación y confirmá el pedido",
  "Pagá por transferencia (mandando el comprobante) o en el mostrador",
  "Te avisamos acá cuando esté listo para retirar — las bebidas se retiran cuando quieras",
];

export default function Home() {
  return (
    <div className="flex min-h-dvh flex-col">
      <section className="relative overflow-hidden bg-brand px-4 pb-16 pt-10 text-white">
        <Link
          href="/mozo"
          aria-label="Panel de mozos"
          className="absolute right-3 top-3 z-10 block rounded-full"
        >
          <Image
            src="/shovel_4281091.png"
            alt=""
            width={44}
            height={44}
            className="h-11 w-11"
          />
        </Link>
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
          <span className="rounded-full bg-navy px-3 py-1 text-xs font-bold uppercase tracking-widest text-white">
            Fiesta de Promesas - Batallón 11
          </span>
          <nav className="mt-5 flex w-full flex-col gap-3">
            <Link
              href="/pedir"
              className="rounded-xl bg-gold px-5 py-4 text-center text-lg font-bold text-navy shadow-md"
            >
              Hacer un pedido
            </Link>
          </nav>
          <div className="mt-6 w-full rounded-xl border border-white/40 bg-white/10 p-4 text-left shadow-sm">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-white">
              Cómo funciona
            </h2>
            <ol className="mt-3 flex flex-col gap-3">
              {steps.map((step, index) => (
                <li key={step} className="flex items-start gap-3 text-sm text-white/80">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gold text-xs font-bold text-navy">
                    {index + 1}
                  </span>
                  {step}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-md px-4 py-8">
        <p className="text-center text-xs text-muted">
          Demo para la fiesta: Stock de prueba.
        </p>
      </section>
    </div>
  );
}
