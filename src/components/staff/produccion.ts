import type { StaffOrder } from "@/lib/types";

export type ProduccionMod = { label: string; qty: number };
export type ProduccionItem = {
  name: string;
  qty: number;
  // Modificaciones simples contadas por unidad ("sin cebolla", "con queso").
  mods: ProduccionMod[];
};

// Suma todo lo que hay que cocinar (por tomar + en preparación) por producto.
// Orden: más cantidad primero; ante empate, alfabético.
export function produccion(orders: StaffOrder[]): ProduccionItem[] {
  const byName = new Map<
    string,
    { name: string; qty: number; mods: Map<string, number> }
  >();
  for (const o of orders) {
    for (const l of o.lines) {
      const name = l.productName.trim();
      const key = name.toLowerCase();
      let item = byName.get(key);
      if (!item) {
        item = { name, qty: 0, mods: new Map() };
        byName.set(key, item);
      }
      item.qty += l.qty;
      for (const r of l.removed) {
        const k = `sin ${r.trim().toLowerCase()}`;
        item.mods.set(k, (item.mods.get(k) ?? 0) + l.qty);
      }
      for (const a of l.added) {
        const k = `con ${a.trim().toLowerCase()}`;
        item.mods.set(k, (item.mods.get(k) ?? 0) + l.qty);
      }
    }
  }
  return [...byName.values()]
    .map((i) => ({
      name: i.name,
      qty: i.qty,
      mods: [...i.mods.entries()]
        .map(([label, qty]) => ({ label, qty }))
        .sort((a, b) => b.qty - a.qty || a.label.localeCompare(b.label)),
    }))
    .sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));
}
