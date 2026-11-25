"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { logoutAction } from "@/app/actions";
import { useLiveEvents } from "@/components/client-utils";
import type { StaffRole, StaffSession } from "@/lib/types";

const ROLE_LABEL: Record<StaffRole, string> = {
  admin: "Administración",
  finanzas: "Finanzas",
  cocina: "Cocina",
  mostrador: "Mostrador",
};

export const STAFF_LINKS: { href: string; label: string; role: StaffRole }[] = [
  { href: "/finanzas", label: "Finanzas", role: "finanzas" },
  { href: "/cocina", label: "Cocina", role: "cocina" },
  { href: "/mostrador", label: "Mostrador", role: "mostrador" },
];

export function allowedLinks(role: StaffRole) {
  return role === "admin"
    ? STAFF_LINKS
    : STAFF_LINKS.filter((l) => l.role === role);
}

export function StaffBar({
  session,
  hidden = false,
}: {
  session: StaffSession;
  hidden?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [lastEvent, setLastEvent] = useState<string | null>(null);

  useLiveEvents(() =>
    setLastEvent(
      new Date().toLocaleTimeString("es-AR", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
    ),
  );

  if (hidden) return null;
  const links = allowedLinks(session.role);

  return (
    <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-line bg-card px-4 py-2">
      <Link
        href="/staff"
        className="flex items-center gap-3"
        aria-label="Inicio de staff"
      >
        <Image
          src="/logo-512.png"
          alt=""
          width={36}
          height={36}
          className="rounded-full bg-navy p-0.5"
        />
        <span className="font-display text-xl uppercase tracking-wide">
          Fiesta de Promesas
        </span>
      </Link>

      <nav aria-label="Pantallas" className="flex flex-wrap gap-1">
        {links.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            aria-current={pathname === l.href ? "page" : undefined}
            className={`flex min-h-12 items-center rounded-lg px-4 text-base font-semibold ${
              pathname === l.href
                ? "bg-gold text-background"
                : "text-muted hover:bg-soft hover:text-foreground"
            }`}
          >
            {l.label}
          </Link>
        ))}
        {session.role === "admin" && (
          <Link
            href="/pantalla"
            className="flex min-h-12 items-center rounded-lg px-4 text-base font-semibold text-muted hover:bg-soft hover:text-foreground"
          >
            Pantalla pública
          </Link>
        )}
      </nav>

      <div className="ml-auto flex items-center gap-4">
        <span
          className="flex items-center gap-2 text-sm text-muted"
          title="La pantalla se actualiza sola"
        >
          <span aria-hidden className="size-2.5 rounded-full bg-emerald-400" />
          En vivo
          {lastEvent && (
            <span className="hidden font-mono text-xs tabular-nums sm:inline">
              · {lastEvent}
            </span>
          )}
        </span>
        <span className="text-sm">
          <span className="font-semibold">{session.name}</span>{" "}
          <span className="text-muted">· {ROLE_LABEL[session.role]}</span>
        </span>
        <form
          action={async () => {
            await logoutAction();
            router.replace("/staff");
            router.refresh();
          }}
        >
          <button
            type="submit"
            className="min-h-12 rounded-lg border border-line px-4 text-base font-semibold text-muted hover:text-foreground"
          >
            Salir
          </button>
        </form>
      </div>
    </header>
  );
}
