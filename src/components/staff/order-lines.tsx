import type { OrderLine } from "@/lib/types";

const SIZES = {
  sm: "text-sm gap-1",
  md: "text-lg gap-1.5",
  lg: "text-2xl gap-2",
  xl: "text-3xl gap-3",
} as const;

// Líneas de un pedido: cantidad × producto, SIN (rojo), CON (dorado), nota.
export function OrderLines({
  lines,
  size = "md",
  tone = "dark",
}: {
  lines: OrderLine[];
  size?: keyof typeof SIZES;
  tone?: "dark" | "paper";
}) {
  const paper = tone === "paper";
  return (
    <ul className={`flex flex-col ${SIZES[size]}`}>
      {lines.map((l) => (
        <li key={l.id} className="leading-tight">
          <p className="font-semibold">
            <span className="font-mono tabular-nums">{l.qty}×</span>{" "}
            {l.productName}
          </p>
          {l.removed.length > 0 && (
            <p className="font-bold uppercase text-flag">
              SIN {l.removed.join(", ")}
            </p>
          )}
          {l.added.length > 0 && (
            <p
              className={
                paper
                  ? "w-fit rounded bg-gold px-1.5 font-bold uppercase text-tinta"
                  : "font-bold uppercase text-gold"
              }
            >
              CON {l.added.join(", ")}
            </p>
          )}
          {l.notes && (
            <p
              className={`w-fit rounded px-1.5 italic ${
                paper ? "bg-tinta/10" : "bg-white/10"
              }`}
            >
              “{l.notes}”
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
