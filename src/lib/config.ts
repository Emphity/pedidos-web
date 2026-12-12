export const EVENT_NAME = "Fiesta de Promesas";

export const PAYMENT_METHODS = [
  { value: "efectivo", label: "Efectivo" },
  { value: "transferencia", label: "Transferencia" },
] as const;

// ---------------------------------------------------------------------
// Apertura del buffet virtual (hora argentina, UTC-3).
// Antes de esta hora el cliente ve el cartel "se habilita a las…" y el
// servidor rechaza pedidos. Pasada la hora se abre solo.
// Para cambiarla: editá la fecha/hora acá (formato ISO con -03:00).
// ---------------------------------------------------------------------
export const BUFFET_OPENS_AT_ISO = "2026-12-12T20:15:00-03:00";
export const BUFFET_OPENS_AT = Date.parse(BUFFET_OPENS_AT_ISO);
export const BUFFET_OPENS_LABEL = new Intl.DateTimeFormat("es-AR", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "America/Argentina/Buenos_Aires",
}).format(BUFFET_OPENS_AT);

export function buffetOpen(now: number = Date.now()): boolean {
  return now >= BUFFET_OPENS_AT;
}
