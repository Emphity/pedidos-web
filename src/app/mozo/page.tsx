import Image from "next/image";
import { AutoRefresh } from "@/components/client-utils";
import { PinLogin } from "@/components/pin-login";
import { Panel } from "@/components/panel";
import { listCatalog, listPanelOrders } from "@/lib/orders";
import { isStaff } from "@/lib/session";
import { logoutAction } from "@/app/actions";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Panel de mozos — Fiesta de Promesas",
};

export default async function MozoPage() {
  if (!(await isStaff())) {
    return <PinLogin showHint={!process.env.STAFF_PIN} />;
  }

  const { unpaid, waiting, preparing, ready, delivered, cancelled } =
    listPanelOrders();
  const catalog = listCatalog();

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6">
      <AutoRefresh />
      <header className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <Image
            src="/logo-512.png"
            alt="Escudo del Batallón 11"
            width={44}
            height={44}
            priority
            className="rounded-full bg-navy p-0.5"
          />
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-brand">
              Fiesta de Promesas · Batallón 11
            </p>
            <h1 className="text-2xl font-bold tracking-tight">
              Panel de mozos
            </h1>
          </div>
        </div>
        <form action={logoutAction}>
          <button
            type="submit"
            className="rounded-lg border border-line bg-card px-3 py-1.5 text-sm font-medium text-muted"
          >
            Salir
          </button>
        </form>
      </header>
      <Panel
        unpaid={unpaid}
        waiting={waiting}
        preparing={preparing}
        ready={ready}
        delivered={delivered}
        cancelled={cancelled}
        catalog={catalog}
      />
    </div>
  );
}
