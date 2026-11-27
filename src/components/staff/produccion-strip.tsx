import type { ProduccionItem } from "./produccion";

const MAX_CHIPS = 8;
const MAX_MODS = 2;

function modsText(item: ProduccionItem): string {
  return item.mods
    .slice(0, MAX_MODS)
    .map((m) => `${m.qty} ${m.label}`)
    .join(" · ");
}

// Franja "Para preparar": total por producto de todo lo pendiente.
// variant "tv": medidas en vw (TV de la cocina). "board": medidas normales (tablet).
export function ProduccionStrip({
  items,
  variant = "board",
}: {
  items: ProduccionItem[];
  variant?: "tv" | "board";
}) {
  const shown = items.slice(0, MAX_CHIPS);
  const extra = items.length - shown.length;

  if (variant === "tv") {
    return (
      <section
        aria-label="Para preparar"
        className="flex shrink-0 items-stretch gap-[1vw] rounded-[0.8vw] border border-line bg-card px-[1vw] py-[0.5vw]"
      >
        <h2 className="flex w-[7vw] shrink-0 items-center font-display text-[2vw] uppercase leading-[1.05] tracking-wide text-gold">
          Para preparar
        </h2>
        {shown.length === 0 ? (
          <p className="flex items-center text-[1.8vw] text-muted">
            Nada pendiente. Cuando entre un pedido, el total aparece acá.
          </p>
        ) : (
          <ul className="grid min-w-0 flex-1 grid-cols-4 gap-x-[0.8vw] gap-y-[0.4vw]">
            {shown.map((i) => (
              <li
                key={i.name}
                className="flex min-w-0 items-center gap-[0.6vw] rounded-[0.5vw] bg-soft px-[0.7vw] py-[0.2vw]"
              >
                <span className="font-display text-[3vw] leading-none text-gold tabular-nums">
                  {i.qty}
                  <span className="text-[1.8vw]">×</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[1.6vw] font-bold leading-tight">
                    {i.name}
                  </span>
                  {i.mods.length > 0 && (
                    <span className="block text-[1.3vw] font-semibold leading-tight text-[#ff8a98]">
                      {modsText(i)}
                    </span>
                  )}
                </span>
              </li>
            ))}
            {extra > 0 && (
              <li className="flex items-center justify-center rounded-[0.5vw] border border-dashed border-line text-[1.65vw] font-bold text-muted">
                +{extra} más
              </li>
            )}
          </ul>
        )}
      </section>
    );
  }

  if (shown.length === 0) return null;
  return (
    <section
      aria-label="Para preparar"
      className="mx-4 mt-3 rounded-2xl border border-line bg-card px-4 py-3"
    >
      <h2 className="font-display text-2xl uppercase tracking-wide text-gold">
        Para preparar
      </h2>
      <ul className="mt-2 flex flex-wrap gap-2">
        {shown.map((i) => (
          <li
            key={i.name}
            className="flex items-center gap-2 rounded-lg bg-soft px-3 py-1.5"
          >
            <span className="font-display text-3xl leading-none text-gold tabular-nums">
              {i.qty}×
            </span>
            <span>
              <span className="block text-lg font-bold leading-tight">
                {i.name}
              </span>
              {i.mods.length > 0 && (
                <span className="block text-sm font-semibold leading-tight text-[#ff8a98]">
                  {modsText(i)}
                </span>
              )}
            </span>
          </li>
        ))}
        {extra > 0 && (
          <li className="flex items-center px-2 text-lg font-bold text-muted">
            +{extra} más
          </li>
        )}
      </ul>
    </section>
  );
}
