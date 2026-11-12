const formatter = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

export function formatMoney(value: number): string {
  return formatter.format(value);
}

export function optionsLabel(options: Record<string, boolean>): string {
  return Object.entries(options)
    .filter(([, wanted]) => wanted)
    .map(([topping]) => topping)
    .join(", ");
}

export function lineLabel(
  productName: string,
  qty: number,
  options: Record<string, boolean>,
): string {
  const extras = optionsLabel(options);
  return extras ? `${qty}× ${productName} — ${extras}` : `${qty}× ${productName}`;
}
