import { AutoRefresh } from "@/components/client-utils";
import { CocinaBoard } from "@/components/staff/cocina-board";
import { listStaffOrders } from "@/lib/orders";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Cocina — Fiesta de Promesas" };

export default async function CocinaPage() {
  const session = await requireStaff(["cocina"], "/cocina");

  const [queue, preparing, ready] = await Promise.all([
    listStaffOrders(["en_cola"], { order: "asc" }),
    listStaffOrders(["en_preparacion"], { order: "asc" }),
    listStaffOrders(["listo"], { limit: 8, order: "desc" }),
  ]);

  return (
    <>
      <AutoRefresh />
      <CocinaBoard
        session={session}
        queue={queue}
        preparing={preparing}
        ready={ready}
      />
    </>
  );
}
