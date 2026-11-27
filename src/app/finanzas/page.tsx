import { AutoRefresh } from "@/components/client-utils";
import { FinanzasBoard } from "@/components/staff/finanzas-board";
import { StaffBar } from "@/components/staff/staff-bar";
import { listAdjustments } from "@/lib/admin";
import { listCatalog, listStaffOrders } from "@/lib/orders";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Finanzas — Fiesta de Promesas" };

export default async function FinanzasPage() {
  const session = await requireStaff(["finanzas"], "/finanzas");

  const [pending, rejected, approved, catalog, adjustments] = await Promise.all([
    listStaffOrders(["pendiente_pago"], { order: "asc" }),
    listStaffOrders(["rechazado"], { order: "desc" }),
    listStaffOrders(["en_cola", "en_preparacion", "listo"], {
      limit: 30,
      order: "desc",
    }),
    listCatalog(),
    // Si la tabla todavía no existe (migración pendiente), la pantalla sigue andando.
    listAdjustments({ onlyPending: true }).catch(() => []),
  ]);

  return (
    <>
      <AutoRefresh />
      <StaffBar session={session} />
      <FinanzasBoard
        pending={pending}
        rejected={rejected}
        approved={approved}
        catalog={catalog}
        adjustments={adjustments}
      />
    </>
  );
}
