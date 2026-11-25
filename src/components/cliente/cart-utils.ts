import type { CartLine, CatalogItem } from "@/lib/types";

export const MAX_QTY = 20;
export const MAX_NOTES = 140;

export function isSoldOut(p: CatalogItem): boolean {
  return !p.available || p.stock <= 0;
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
  return isSoldOut(p) ? "soldout" : null;
}

export function cartTotals(lines: CartLine[], byId: Map<number, CatalogItem>) {
  let count = 0;
  let total = 0;
  for (const l of lines) {
    const p = byId.get(l.productId);
    if (!p || isSoldOut(p)) continue;
    count += l.qty;
    total += p.price * l.qty;
  }
  return { count, total };
}
