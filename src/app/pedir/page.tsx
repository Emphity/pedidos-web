import Image from "next/image";
import Link from "next/link";
import { listCatalog } from "@/lib/orders";
import { PedirClient } from "@/components/pedir-client";
import { HeroWaves } from "@/components/hero-waves";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Hacer pedido — Fiesta de Promesas",
};

export default function PedirPage() {
  const catalog = listCatalog();

  return (
    <div className="min-h-dvh">
      <header className="relative overflow-hidden bg-brand pb-12 pt-4 text-white">
        <div className="relative z-10 mx-auto w-full max-w-md px-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-sm text-white/75 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          >
            ← Volver
          </Link>
          <div className="mt-3 flex items-center gap-3">
            <Image
              src="/logo-512.png"
              alt="Escudo del Batallón 11 Gral. José M. Paz"
              width={52}
              height={52}
              priority
              className="rounded-full bg-white p-0.5 shadow"
            />
            <div>
              <p className="text-sm text-white/75">Fiesta de Promesas</p>
              <h1 className="font-display text-3xl uppercase leading-none">
                Hacé tu pedido
              </h1>
            </div>
          </div>
        </div>
        <HeroWaves className="h-10" />
      </header>
      <PedirClient catalog={catalog} />
    </div>
  );
}
