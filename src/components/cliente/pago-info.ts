// =====================================================================
// DATOS DE TRANSFERENCIA — COMPLETAR ANTES DE LA FIESTA
// Reemplazá los valores "COMPLETAR…" por los reales. Mientras sigan así,
// el checkout muestra un cartel de "datos sin completar" a quien arma el pedido.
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
