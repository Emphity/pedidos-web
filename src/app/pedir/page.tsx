import Image from "next/image";
import { listCatalog } from "@/lib/orders";
import { PedirClient } from "@/components/pedir-client";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Hacer pedido — Fiesta de Promesas",
};

export default function PedirPage() {
  const catalog = listCatalog();

  return (
    <div className="min-h-dvh">
      <header className="relative overflow-hidden bg-brand px-4 pb-6 pt-6 text-white">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-8">
          <span className="absolute -left-8 top-3 h-5 w-[55%] -rotate-3 rounded-full bg-flag" />
          <span className="absolute -left-10 top-6 h-4 w-[70%] -rotate-2 rounded-full bg-gold" />
        </div>
        <div className="relative mx-auto flex w-full max-w-md items-center gap-3">
          <Image
            src="/logo-512.png"
            alt="Escudo del Batallón 11"
            width={56}
            height={56}
            priority
            className="rounded-full bg-white p-0.5 shadow"
          />
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-gold">
              Fiesta de Promesas · Batallón 11
            </p>
            <h1 className="text-2xl font-bold tracking-tight">
              Hacé tu pedido
            </h1>
          </div>
        </div>
      </header>
      <PedirClient catalog={catalog} />
    </div>
  );
}
