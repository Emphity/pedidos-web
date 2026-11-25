import type { OrderLine, OrderStatus } from "@/lib/types";

const money = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

// 3500 -> "$ 3.500"
export function formatMoney(n: number): string {
  return money.format(n).replace(/ /g, " ");
}

const STATUS_LABELS: Record<OrderStatus, string> = {
  pendiente_pago: "Esperando pago",
  rechazado: "Pago rechazado",
  en_cola: "En cola",
  en_preparacion: "En preparación",
  listo: "Listo para retirar",
  entregado: "Entregado",
  cancelado: "Cancelado",
};

export function statusLabel(s: OrderStatus): string {
  return STATUS_LABELS[s] ?? s;
}

// "2× Hamburguesa — sin cebolla, con cheddar"
export function lineLabel(
  line: Pick<OrderLine, "productName" | "qty" | "removed" | "added">,
): string {
  const parts = [
    ...line.removed.map((r) => `sin ${r}`),
    ...line.added.map((a) => `con ${a}`),
  ];
  const base = `${line.qty}× ${line.productName}`;
  return parts.length ? `${base} — ${parts.join(", ")}` : base;
}

// "hace 4 min"
export function elapsedLabel(iso: string, now: number): string {
  const seconds = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));
  if (seconds < 45) return "recién";
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest ? `hace ${hours} h ${rest} min` : `hace ${hours} h`;
  }
  return `hace ${Math.floor(hours / 24)} d`;
}
