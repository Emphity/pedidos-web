import Link from "next/link";
import { AccesosAdmin } from "@/components/admin/accesos-admin";
import { CajaAdmin } from "@/components/admin/caja-admin";
import { CartaAdmin } from "@/components/admin/carta-admin";
import { AutoRefresh } from "@/components/client-utils";
import { StaffBar } from "@/components/staff/staff-bar";
import {
  cashSummary,
  listAdjustments,
  listProductsAdmin,
  listStaffUsers,
} from "@/lib/admin";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Admin — Fiesta de Promesas" };

const TABS = [
  { id: "carta", label: "Carta y stock" },
  { id: "accesos", label: "Accesos" },
  { id: "caja", label: "Caja" },
] as const;
type TabId = (typeof TABS)[number]["id"];

function parseTab(raw: string | string[] | undefined): TabId {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return TABS.some((t) => t.id === v) ? (v as TabId) : "carta";
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const session = await requireStaff([], "/admin");
  const tab = parseTab((await searchParams).tab);

  return (
    <>
      <AutoRefresh />
      <StaffBar session={session} />
      <main className="mx-auto w-full max-w-[1500px] flex-1 px-4 py-4">
        <h1 className="sr-only">Administración</h1>
        <nav aria-label="Secciones de administración" className="mb-5">
          <ul className="flex flex-wrap gap-1">
            {TABS.map((t) => (
              <li key={t.id}>
                <Link
                  href={`/admin?tab=${t.id}`}
                  aria-current={tab === t.id ? "page" : undefined}
                  className={`flex min-h-12 items-center rounded-lg px-5 text-base font-semibold ${
                    tab === t.id
                      ? "bg-gold text-background"
                      : "border border-line text-muted hover:text-foreground"
                  }`}
                >
                  {t.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {tab === "carta" && <CartaAdmin products={await listProductsAdmin()} />}
        {tab === "accesos" && <AccesosAdmin users={await listStaffUsers()} />}
        {tab === "caja" && <CajaTab />}
      </main>
    </>
  );
}

async function CajaTab() {
  const [lines, adjustments] = await Promise.all([
    cashSummary(),
    listAdjustments({ onlyPending: true }),
  ]);
  return <CajaAdmin lines={lines} adjustments={adjustments} />;
}
