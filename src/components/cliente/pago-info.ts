// =====================================================================
// DATOS DE TRANSFERENCIA — COMPLETAR ANTES DE LA FIESTA
// Reemplazá los valores "COMPLETAR…" por los reales. Mientras sigan así, la
// transferencia igual funciona (no bloquea): el checkout no muestra los datos y
// le pide al cliente que consulte el alias en la mesa de finanzas.
// =====================================================================
export const PAYMENT_INFO = {
  alias: "COMPLETAR.ALIAS",
  cbu: "COMPLETAR CBU (22 dígitos)",
  titular: "COMPLETAR TITULAR DE LA CUENTA",
  banco: "COMPLETAR BANCO",
};

export function paymentInfoIncomplete(): boolean {
  return Object.values(PAYMENT_INFO).some((v) => v.includes("COMPLETAR"));
}
