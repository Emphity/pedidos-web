"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const tabs = [
  { href: "/mozo", label: "Panel" },
  { href: "/mozo/pagos", label: "Pagos" },
];

export function StaffTabs() {
  const pathname = usePathname();

  return (
    <nav className="flex flex-wrap gap-1 rounded-xl border border-line bg-card p-1">
      {tabs.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={
              active
                ? "rounded-lg bg-navy px-3 py-1.5 text-sm font-bold text-gold"
                : "rounded-lg px-3 py-1.5 text-sm font-semibold text-muted transition-colors hover:text-foreground"
            }
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
