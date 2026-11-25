import Image from "next/image";
import { connection } from "next/server";
import { AutoRefresh } from "@/components/client-utils";
import { listStaffOrders } from "@/lib/orders";

export const dynamic = "force-dynamic";

export const metadata = { title: "Pedidos listos — Fiesta de Promesas" };

// TV pública junto al mostrador. Sin login y sin datos personales: solo números.
export default async function PantallaPage() {
  await connection();

  const [ready, cooking] = await Promise.all([
    listStaffOrders(["listo"], { order: "asc" }),
    listStaffOrders(["en_cola", "en_preparacion"], { order: "asc" }),
  ]);

  return (
    <div className="flex h-dvh flex-col overflow-hidden px-[3vw] py-[2.5vh]">
      <AutoRefresh />
      <header className="flex items-center gap-5">
        <Image
          src="/logo-512.png"
          alt=""
          width={72}
          height={72}
          priority
          className="rounded-full bg-navy p-1"
        />
        <h1 className="font-display text-[clamp(2.5rem,5vw,5rem)] uppercase leading-none tracking-wide">
          Listos para retirar
        </h1>
        <p className="ml-auto max-w-md text-right text-[clamp(1rem,1.6vw,1.6rem)] text-muted">
          Retirá en el mostrador con tu número.
        </p>
      </header>

      <main className="mt-[3vh] min-h-0 flex-1">
        {ready.length === 0 ? (
          <p className="pt-[8vh] text-center text-[clamp(1.5rem,3vw,3rem)] text-muted">
            Todavía no hay pedidos listos. Tu número aparece acá cuando salga.
          </p>
        ) : (
          <ul
            aria-label="Pedidos listos"
            className="grid h-full content-start gap-[1.5vw]"
            style={{
              gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 15vw), 1fr))",
            }}
          >
            {ready.map((o) => (
              <li
                key={o.number}
                className="talon pantalla-talon flex items-center justify-center py-[2vh] font-display text-[clamp(4rem,9vw,10rem)] leading-none"
              >
                {o.number}
              </li>
            ))}
          </ul>
        )}
      </main>

      <footer className="mt-[2vh] flex items-center gap-[2vw] border-t border-line pt-[2vh]">
        <h2 className="shrink-0 font-display text-[clamp(1.25rem,2.2vw,2.2rem)] uppercase tracking-wide text-muted">
          En cocina
        </h2>
        {cooking.length === 0 ? (
          <p className="text-[clamp(1rem,1.6vw,1.6rem)] text-muted">
            Sin pedidos en preparación.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-[1vw]">
            {cooking.map((o) => (
              <li
                key={o.number}
                className="rounded-lg border border-line bg-card px-[1vw] font-mono text-[clamp(1.25rem,2.4vw,2.4rem)] font-bold tabular-nums"
              >
                {o.number}
              </li>
            ))}
          </ul>
        )}
      </footer>
    </div>
  );
}
