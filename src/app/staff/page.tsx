import Link from "next/link";
import { getStaffSession } from "@/lib/session";
import { EstadoSistema } from "@/components/staff/estado-sistema";
import { StaffBar } from "@/components/staff/staff-bar";
import { allowedLinks } from "@/components/staff/staff-links";
import { StaffLogin } from "@/components/staff/staff-login";

export const dynamic = "force-dynamic";

export const metadata = { title: "Staff — Fiesta de Promesas" };

const DESCRIPTIONS: Record<string, string> = {
  "/finanzas": "Verificá pagos, aceptá o rechazá y manejá la carta.",
  "/cocina": "Tomá pedidos, prepará y marcá listos.",
  "/mostrador": "Entregá los pedidos que están listos.",
  "/admin": "Carta, stock, accesos y caja.",
};

// Solo rutas internas: evita redirecciones abiertas desde ?next=.
function safeNext(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "";
  return value;
}

export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const session = await getStaffSession();

  if (!session) {
    const { next } = await searchParams;
    return <StaffLogin next={safeNext(next)} />;
  }

  const links = allowedLinks(session.role);

  return (
    <>
      <StaffBar session={session} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10">
        <h1 className="font-display text-5xl uppercase tracking-wide">
          Hola, {session.name}
        </h1>
        <p className="mt-2 text-lg text-muted">Elegí tu pantalla.</p>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {links.map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                className="flex h-full min-h-32 flex-col justify-between rounded-2xl border border-line bg-card p-5 hover:border-gold"
              >
                <span className="font-display text-3xl uppercase tracking-wide">
                  {l.label}
                </span>
                <span className="mt-2 text-muted">{DESCRIPTIONS[l.href]}</span>
              </Link>
            </li>
          ))}
          {session.role === "admin" && (
            <li>
              <Link
                href="/pantalla"
                className="flex h-full min-h-32 flex-col justify-between rounded-2xl border border-line bg-card p-5 hover:border-gold"
              >
                <span className="font-display text-3xl uppercase tracking-wide">
                  Pantalla pública
                </span>
                <span className="mt-2 text-muted">
                  La TV del mostrador con los números listos.
                </span>
              </Link>
            </li>
          )}
          {(session.role === "admin" || session.role === "cocina") && (
            <li>
              <Link
                href="/cocina/tv"
                className="flex h-full min-h-32 flex-col justify-between rounded-2xl border border-line bg-card p-5 hover:border-gold"
              >
                <span className="font-display text-3xl uppercase tracking-wide">
                  Cocina en la TV
                </span>
                <span className="mt-2 text-muted">
                  Tablero grande para el televisor de la cocina.
                </span>
              </Link>
            </li>
          )}
          {(session.role === "admin" || session.role === "finanzas") && (
            <li>
              <Link
                href="/staff/contingencia"
                className="flex h-full min-h-32 flex-col justify-between rounded-2xl border border-line bg-card p-5 hover:border-gold"
              >
                <span className="font-display text-3xl uppercase tracking-wide">
                  Plan de contingencia
                </span>
                <span className="mt-2 text-muted">
                  Hoja para imprimir si se cae el sistema.
                </span>
              </Link>
            </li>
          )}
        </ul>
        {session.role === "admin" && <EstadoSistema />}
      </main>
    </>
  );
}
