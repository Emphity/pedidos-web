import type { StaffRole } from "@/lib/types";

// Compartido entre server y client components (sin "use client").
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
