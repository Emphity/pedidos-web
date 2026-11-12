import { AutoRefresh } from "@/components/client-utils";
import { PinLogin } from "@/components/pin-login";
import { Panel } from "@/components/panel";
import {
  listCatalog,
  listPanelOrders,
  listPanelLines,
} from "@/lib/orders";
import { isStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Panel de mozos — Fiesta de Promesas",
};

export default async function MozoPage() {
  if (!(await isStaff())) {
    return <PinLogin showHint={!process.env.STAFF_PIN} />;
  }

  const { unpaid, delivered, cancelled } = listPanelOrders();
  const lines = listPanelLines();
  const catalog = listCatalog();

  return (
    <>
      <AutoRefresh />
      <Panel
        unpaidCount={unpaid.length}
        lines={lines}
        delivered={delivered}
        cancelled={cancelled}
        catalog={catalog}
      />
    </>
  );
}
