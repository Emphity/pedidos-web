import Link from "next/link";
import { ImprimirBoton } from "@/components/staff/imprimir-boton";
import { StaffBar } from "@/components/staff/staff-bar";
import { formatMoney } from "@/lib/format";
import { listCatalog } from "@/lib/orders";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Plan de contingencia — Fiesta de Promesas" };

const TALONES = 8;

const PASOS: { titulo: string; pasos: string[] }[] = [
  {
    titulo: "Caja / Finanzas",
    pasos: [
      "Tomá cada pedido en un talón de papel (hoja de talones).",
      "Cobrá y marcá en el talón si pagó en efectivo o por transferencia.",
      "Anotá el nombre y el total. Sumá con calculadora si hace falta.",
      "Pasá el talón a cocina y dale al cliente la parte de abajo (el comprobante) con el mismo número.",
    ],
  },
  {
    titulo: "Cocina",
    pasos: [
      "Cociná con los talones de papel, en el orden en que llegan.",
      "Identificá cada pedido por el N° de talón (P-001, P-002…).",
      "Cuando está listo, pasalo al mostrador junto con el talón.",
    ],
  },
  {
    titulo: "Mostrador",
    pasos: [
      "Llamá en voz alta por N° de talón y nombre.",
      "Pedile al cliente su comprobante y chequeá que el número coincida.",
      "Marcá el talón como entregado y guardalo en orden.",
    ],
  },
  {
    titulo: "Cuando vuelve el sistema",
    pasos: [
      "Entrá a Finanzas y tocá \"Cargar pedidos en papel\".",
      "Cargá cada talón: N° de talón, nombre, pago y productos.",
      "Si el pedido todavía no se cocinó, elegí \"Mandar a cocina\".",
      "Si ya se entregó, elegí \"Ya se entregó\": queda registrado para ventas y stock.",
    ],
  },
];

function talon(n: number): string {
  return `P-${String(n).padStart(3, "0")}`;
}

export default async function ContingenciaPage({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string | string[] }>;
}) {
  const session = await requireStaff(["finanzas"], "/staff/contingencia");
  const { desde } = await searchParams;
  const raw = Number(Array.isArray(desde) ? desde[0] : desde);
  const start = Number.isInteger(raw) && raw >= 1 && raw < 100000 ? raw : 1;

  const catalog = (await listCatalog()).filter((p) => p.available);
  const comidas = catalog.filter((p) => p.category === "comida");
  const bebidas = catalog.filter((p) => p.category === "bebida");
  const numeros = Array.from({ length: TALONES }, (_, i) => start + i);

  return (
    <>
      <style>{`
        @page { size: A4; margin: 10mm; }
        @media print {
          html, body { background: #fff !important; color: #000 !important; }
        }
      `}</style>
      <div className="print:hidden">
        <StaffBar session={session} />
      </div>
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 print:max-w-none print:p-0 print:text-black">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div>
            <h1 className="font-display text-4xl uppercase tracking-wide">
              Plan de contingencia
            </h1>
            <p className="text-muted">
              Imprimí esta hoja (A4) y guardala en caja por si se cae el sistema.
              Talones desde {talon(start)}; para seguir numerando usá{" "}
              <code>?desde={start + TALONES}</code> en la dirección.
            </p>
          </div>
          <div className="flex gap-3">
            <Link
              href={`/staff/contingencia?desde=${start + TALONES}`}
              className="flex min-h-12 items-center rounded-lg border border-line px-4 font-semibold text-muted hover:text-foreground"
            >
              Siguiente tanda de talones
            </Link>
            <ImprimirBoton />
          </div>
        </div>

        {/* Página 1: qué hacer */}
        <section className="break-after-page print:text-black">
          <h2 className="font-display text-4xl uppercase tracking-wide">
            Qué hacer si se cae el sistema
          </h2>
          <div className="mt-4 grid gap-4 print:gap-3">
            {PASOS.map((g) => (
              <div
                key={g.titulo}
                className="rounded-2xl border border-line bg-card p-4 print:border-black print:bg-white print:break-inside-avoid"
              >
                <h3 className="font-display text-2xl uppercase tracking-wide">
                  {g.titulo}
                </h3>
                <ol className="mt-2 list-decimal space-y-1 pl-6 text-lg">
                  {g.pasos.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
          <p className="mt-4 rounded-2xl border border-gold p-4 text-lg print:border-black">
            <strong>Antes de volver al sistema:</strong> el admin confirma en
            Staff que el estado diga “Base de datos OK” y avisa a cada puesto.
            Hasta que se carguen todos los talones, la cocina sigue con el papel.
          </p>
        </section>

        {/* Página 2: carta */}
        <section className="break-after-page print:text-black">
          <h2 className="font-display text-4xl uppercase tracking-wide">
            Carta y precios
          </h2>
          {[
            { titulo: "Comidas", items: comidas },
            { titulo: "Bebidas", items: bebidas },
          ].map(
            (g) =>
              g.items.length > 0 && (
                <div key={g.titulo} className="mt-5">
                  <h3 className="border-b-2 border-gold pb-1 font-display text-2xl uppercase tracking-wide print:border-black">
                    {g.titulo}
                  </h3>
                  <ul>
                    {g.items.map((p) => (
                      <li
                        key={p.id}
                        className="flex items-baseline justify-between gap-4 border-b border-line py-2 text-2xl print:border-black/30"
                      >
                        <span className="font-bold">{p.name}</span>
                        <span className="font-bold tabular-nums">
                          {formatMoney(p.price)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ),
          )}
        </section>

        {/* Páginas 3+: talones */}
        <section aria-label="Talones en blanco" className="print:text-black">
          <h2 className="mb-3 font-display text-4xl uppercase tracking-wide print:hidden">
            Talones en blanco
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 print:grid-cols-2 print:gap-2">
            {numeros.map((n) => (
              <article
                key={n}
                className="flex flex-col rounded-lg border-2 border-line bg-card p-2 text-sm print:break-inside-avoid print:border-black print:bg-white"
              >
                <header className="flex items-baseline justify-between border-b border-line pb-1 print:border-black">
                  <span className="font-display text-xl uppercase tracking-wide">
                    Talón
                  </span>
                  <span className="font-mono text-xl font-bold">{talon(n)}</span>
                </header>
                <p className="mt-1">
                  Nombre: <span className="inline-block w-3/4 border-b border-current align-bottom">&nbsp;</span>
                </p>
                <ul className="mt-1 grid grid-cols-2 gap-x-2 text-xs leading-tight">
                  {catalog.map((p) => (
                    <li key={p.id} className="flex items-center gap-1 py-px">
                      <span
                        aria-hidden
                        className="inline-block h-3.5 w-5 shrink-0 border border-current"
                      />
                      <span className="truncate">{p.name}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2">
                  Total: $ <span className="inline-block w-24 border-b border-current align-bottom">&nbsp;</span>
                </p>
                <p className="mt-1">
                  Pago: <span aria-hidden>☐</span> Efectivo{" "}
                  <span aria-hidden>☐</span> Transferencia
                </p>
                <div className="mt-2 flex items-center justify-between border-t-2 border-dashed border-current pt-1 text-xs">
                  <span aria-hidden>✂ Comprobante</span>
                  <span className="font-mono text-base font-bold">{talon(n)}</span>
                </div>
              </article>
            ))}
          </div>
        </section>
      </main>
    </>
  );
}
