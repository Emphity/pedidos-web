import { AutoRefresh } from "@/components/client-utils";
import { PinLogin } from "@/components/pin-login";
import { PaymentsPanel } from "@/components/payments-panel";
import { listPanelData } from "@/lib/orders";
import { isStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Confirmación de pagos — Fiesta de Promesas",
};

export default async function PagosPage() {
  if (!(await isStaff())) {
    return <PinLogin showHint={!process.env.STAFF_PIN} />;
  }

  const { unpaid } = listPanelData();

  return (
    <>
      <AutoRefresh />
      <PaymentsPanel unpaid={unpaid} />
    </>
  );
}
