import { AutoRefresh } from "@/components/client-utils";
import { CocinaTv } from "@/components/staff/cocina-tv";
import { listStaffOrders } from "@/lib/orders";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Cocina TV — Fiesta de Promesas" };

// Tablero de solo lectura para el televisor de la cocina (sin barra de staff).
export default async function CocinaTvPage() {
  await requireStaff(["cocina"], "/cocina/tv");

  const [queue, preparing, ready] = await Promise.all([
    listStaffOrders(["en_cola"], { order: "asc" }),
    listStaffOrders(["en_preparacion"], { order: "asc" }),
    listStaffOrders(["listo"], { limit: 50, order: "desc" }),
  ]);

  return (
    <>
      <AutoRefresh />
      <CocinaTv queue={queue} preparing={preparing} ready={ready} />
    </>
  );
}
