import { AutoRefresh } from "@/components/client-utils";
import { MostradorBoard } from "@/components/staff/mostrador-board";
import { StaffBar } from "@/components/staff/staff-bar";
import { listStaffOrders } from "@/lib/orders";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Mostrador — Fiesta de Promesas" };

export default async function MostradorPage() {
  const session = await requireStaff(["mostrador"], "/mostrador");

  const [ready, delivered] = await Promise.all([
    listStaffOrders(["listo"], { order: "asc" }),
    listStaffOrders(["entregado"], { limit: 20, order: "desc" }),
  ]);

  return (
    <>
      <AutoRefresh />
      <StaffBar session={session} />
      <MostradorBoard ready={ready} delivered={delivered} />
    </>
  );
}
