import { StaffBar } from "@/components/staff/staff-bar";
import { CargaPapel } from "@/components/staff/carga-papel";
import { listCatalog } from "@/lib/orders";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Cargar pedidos en papel — Fiesta de Promesas" };

export default async function PapelPage() {
  const session = await requireStaff(["finanzas"], "/finanzas/papel");
  const catalog = await listCatalog();

  return (
    <>
      <StaffBar session={session} />
      <CargaPapel catalog={catalog} />
    </>
  );
}
