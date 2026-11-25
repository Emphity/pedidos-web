"use client";

import { useOptimistic } from "react";
import { setProductAvailabilityAction } from "@/app/actions";
import type { CatalogItem } from "@/lib/types";
import { useRun } from "./use-run";

// Marcar productos agotados / disponibles.
export function CartaPanel({ catalog }: { catalog: CatalogItem[] }) {
  const { run, pending } = useRun();
  const [items, setAvailability] = useOptimistic(
    catalog,
    (state, change: { id: number; available: boolean }) =>
      state.map((p) =>
        p.id === change.id ? { ...p, available: change.available } : p,
      ),
  );

  function toggle(p: CatalogItem) {
    const available = !p.available;
    run({
      optimistic: () => setAvailability({ id: p.id, available }),
      action: () => setProductAvailabilityAction(p.id, available),
      success: {
        message: available
          ? `${p.name} vuelve a estar disponible`
          : `${p.name} marcado como agotado`,
      },
    });
  }

  const groups: { title: string; items: CatalogItem[] }[] = [
    { title: "Comida", items: items.filter((p) => p.category === "comida") },
    { title: "Bebidas", items: items.filter((p) => p.category === "bebida") },
  ];

  return (
    <div className="flex flex-col gap-5">
      {groups.map(
        (g) =>
          g.items.length > 0 && (
            <section key={g.title} aria-label={g.title}>
              <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-muted">
                {g.title}
              </h3>
              <ul className="flex flex-col gap-2">
                {g.items.map((p) => (
                  <li
                    key={p.id}
                    className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-line bg-background px-3 py-2"
                  >
                    <span className="min-w-0">
                      <span
                        className={`block truncate font-semibold ${
                          p.available ? "" : "text-muted line-through"
                        }`}
                      >
                        {p.name}
                      </span>
                      <span className="font-mono text-xs tabular-nums text-muted">
                        stock {p.stock}
                      </span>
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={p.available}
                      aria-label={`${p.name}: ${p.available ? "disponible" : "agotado"}`}
                      disabled={pending}
                      onClick={() => toggle(p)}
                      className={`min-h-12 shrink-0 rounded-lg border px-3 text-sm font-bold disabled:opacity-50 ${
                        p.available
                          ? "border-line text-foreground hover:border-flag hover:text-flag"
                          : "border-flag bg-flag text-white"
                      }`}
                    >
                      {p.available ? "Marcar agotado" : "Agotado · reponer"}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ),
      )}
    </div>
  );
}
