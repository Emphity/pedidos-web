import Image from "next/image";
import { connection } from "next/server";
import { AutoRefresh } from "@/components/client-utils";
import { listStaffOrders } from "@/lib/orders";

export const dynamic = "force-dynamic";

export const metadata = { title: "Pedidos listos — Fiesta de Promesas" };

// Tamaño de los números listos según cuántos hay: pocos grandes, muchos chicos,
// para que entren todos en pantalla (TV 1920x1080) sin scroll.
// Reparte el área disponible entre los números listos: elige la cantidad de
// columnas que deja cada ticket lo más grande posible y que entren TODOS sin
// scroll. Medidas en vw, pensadas para una TV 16:9; min() con vh por si no lo es.
const AREA_W = 94; // ancho útil (vw)
const AREA_H = 37; // alto útil (vw) ≈ 66vh en 16:9, descontando título y pie
const GAP = 0.8; // vw
const TILE_RATIO = 1.7; // ancho / alto de cada ticket
const MAX_H = 11; // tope de alto (vw) para que pocos números no sean gigantes

function readySizing(n: number) {
  let best = { cols: 1, h: 0 };
  for (let cols = 1; cols <= Math.max(1, n); cols++) {
    const rows = Math.ceil(n / cols);
    const w = (AREA_W - GAP * (cols - 1)) / cols;
    const h = (AREA_H - GAP * (rows - 1)) / rows;
    const size = Math.min(w / TILE_RATIO, h, MAX_H);
    // Ante empate, más columnas (menos filas): con pocos números van en una fila.
    if (size >= best.h - 0.01) best = { cols, h: size };
  }
  const h = best.h.toFixed(2);
  const hVh = (best.h * (16 / 9)).toFixed(2);
  const tileH = `min(${h}vw, ${hVh}vh)`;
  return {
    list: {
      gridTemplateColumns: `repeat(${best.cols}, minmax(0, ${(best.h * TILE_RATIO).toFixed(2)}vw))`,
      gridAutoRows: tileH,
      gap: `${GAP}vw`,
    },
    item: { fontSize: `calc(${tileH} * 0.7)` },
  };
}

// TV pública junto al mostrador. Sin login y sin datos personales: solo números.
export default async function PantallaPage() {
  await connection();

  const [ready, cooking] = await Promise.all([
    listStaffOrders(["listo"], { order: "asc" }),
    listStaffOrders(["en_cola", "en_preparacion"], { order: "asc" }),
  ]);

  // El que se marcó listo más recientemente va al final (y se destaca).
  ready.sort((a, b) =>
    Date.parse(a.readyAt ?? a.createdAt) - Date.parse(b.readyAt ?? b.createdAt),
  );
  const sizing = readySizing(ready.length);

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
            className="grid h-full content-start"
            style={sizing.list}
          >
            {ready.map((o, i) => (
              <li
                key={o.number}
                // El último que salió va en dorado (un anillo no se ve: el troquelado lo recorta).
                style={
                  i === ready.length - 1 && ready.length > 1
                    ? { ...sizing.item, background: "var(--color-gold)" }
                    : sizing.item
                }
                className="talon pantalla-talon flex items-center justify-center font-display leading-none"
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
