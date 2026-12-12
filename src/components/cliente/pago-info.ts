// =====================================================================
// DATOS DE TRANSFERENCIA (Mercado Pago)
// Si algún valor vuelve a decir "COMPLETAR…", el checkout no muestra los datos
// y le pide al cliente que consulte el alias en la mesa del buffet.
// =====================================================================
export const PAYMENT_INFO = {
  alias: "bata11.promesas",
  cvu: "0000003100039373010316",
  titular: "Juan Santiago Salvay Mendez",
  banco: "Mercado Pago",
};

export function paymentInfoIncomplete(): boolean {
  return Object.values(PAYMENT_INFO).some((v) => v.includes("COMPLETAR"));
}
