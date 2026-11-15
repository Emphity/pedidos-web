import { AutoRefresh } from "@/components/client-utils";
import { PinLogin } from "@/components/pin-login";
import { Panel } from "@/components/panel";
import { listCatalog, listPanelData } from "@/lib/orders";
import { isStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Panel de mozos — Fiesta de Promesas",
};

export default async function MozoPage() {
  if (!(await isStaff())) {
    return <PinLogin showHint={!process.env.STAFF_PIN} />;
  }

  const { unpaid, delivered, cancelled, lines } = listPanelData();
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
