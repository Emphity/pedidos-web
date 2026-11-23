import Image from "next/image";
import { logoutAction } from "@/app/actions";
import { isStaff } from "@/lib/session";
import { StaffTabs } from "@/components/staff-tabs";

// Header + pestañas compartidos por /mozo y /mozo/pagos.
// Sin sesión el layout no agrega nada: cada página muestra su PinLogin.
export default async function MozoLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!(await isStaff())) {
    return children;
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6">
      <header className="mb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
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
                Panel de administración de pedidos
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
        </div>
        <div className="mt-3">
          <StaffTabs />
        </div>
      </header>
      {children}
    </div>
  );
}
