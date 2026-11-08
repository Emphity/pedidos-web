export const EVENT_NAME = "Fiesta de Promesas";

export const TABLE_SECTIONS = [
  "A",
  "B",
  "C",
  "D",
] as const;

export const TABLE_NUMBERS = ["1", "2", "3", "4", "5", "6", "7", "8"] as const;

export const PAYMENT_METHODS = [
  { value: "efectivo", label: "Efectivo" },
  { value: "transferencia", label: "Transferencia" },
] as const;
