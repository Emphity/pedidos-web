import type { CartLine, CatalogItem } from "@/lib/types";

export const MAX_QTY = 20;
export const MAX_NOTES = 140;
// Desde cuántas unidades libres se avisa "Quedan N".
export const LOW_STOCK = 10;

// `p.stock` es lo que queda libre para todos (lo reservado en carritos ya está
// descontado, incluido lo de este celular). `held` es lo que este celular
// tiene reservado de ese producto.
export function cartQty(lines: CartLine[], productId: number): number {
  let n = 0;
  for (const l of lines) if (l.productId === productId) n += l.qty;
  return n;
}

// Cuántas unidades más se pueden agregar al carrito.
export function remainingFor(p: CatalogItem, held: number, inCart: number): number {
  if (!p.available) return 0;
  return Math.max(0, p.stock + held - inCart);
}

// Cantidad pedida por producto (lo que se manda a reservar).
export function wantedByProduct(lines: CartLine[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const l of lines) out[String(l.productId)] = (out[String(l.productId)] ?? 0) + l.qty;
  return out;
}

// Baja las líneas de un producto hasta `max` unidades, empezando por las
// últimas que se agregaron.
export function clampProduct(lines: CartLine[], productId: number, max: number): CartLine[] {
  let excess = cartQty(lines, productId) - max;
  if (excess <= 0) return lines;
  const next = [...lines];
  for (let i = next.length - 1; i >= 0 && excess > 0; i--) {
    const l = next[i];
    if (l.productId !== productId) continue;
    const cut = Math.min(l.qty, excess);
    excess -= cut;
    if (cut === l.qty) next.splice(i, 1);
    else next[i] = { ...l, qty: l.qty - cut };
  }
  return next;
}

export function hasOptions(p: CatalogItem): boolean {
  return p.ingredients.length > 0 || p.extras.length > 0;
}

export function newLineId(): string {
  return `l_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

const sameSet = (a: string[], b: string[]) =>
  a.length === b.length &&
  [...a].sort().join("\u0000") === [...b].sort().join("\u0000");

type Config = Pick<CartLine, "productId" | "removed" | "added" | "notes">;

export function sameConfig(a: Config, b: Config): boolean {
  return (
    a.productId === b.productId &&
    sameSet(a.removed, b.removed) &&
    sameSet(a.added, b.added) &&
    a.notes.trim() === b.notes.trim()
  );
}

export function lineIssue(
  line: CartLine,
  byId: Map<number, CatalogItem>,
): "missing" | "soldout" | null {
  const p = byId.get(line.productId);
  if (!p) return "missing";
  return p.available ? null : "soldout";
}

export function cartTotals(lines: CartLine[], byId: Map<number, CatalogItem>) {
  let count = 0;
  let total = 0;
  for (const l of lines) {
    const p = byId.get(l.productId);
    if (!p || !p.available) continue;
    count += l.qty;
    total += p.price * l.qty;
  }
  return { count, total };
}
