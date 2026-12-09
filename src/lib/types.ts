// =====================================================================
// CONTRATO compartido entre servidor y pantallas. No cambiar nombres sin
// actualizar todas las vistas (cliente, finanzas, cocina, mostrador).
// =====================================================================

export type Category = "comida" | "bebida";
export type PaymentMethod = "efectivo" | "transferencia";
export type StaffRole = "admin" | "finanzas" | "cocina" | "mostrador";

export type OrderStatus =
  | "pendiente_pago" // espera verificación de finanzas
  | "rechazado" // finanzas no encontró el pago
  | "en_cola" // pagado, en cocina "por tomar"
  | "en_preparacion" // tomado por alguien de cocina (claimedBy)
  | "listo" // en el mostrador, se avisa al celular
  | "entregado" // retirado
  | "cancelado";

// ---------- Carta ----------
export type CatalogItem = {
  id: number;
  name: string;
  description: string;
  price: number; // pesos enteros
  category: Category;
  ingredients: string[]; // incluidos, se pueden sacar
  extras: string[]; // opcionales, se pueden agregar
  stock: number;
  available: boolean;
};

// ---------- Stock en vivo ----------
// `stock` es lo que queda LIBRE: lo que está en carritos de otros (reservado)
// ya está descontado. `held` es lo que este celular tiene reservado.
export type StockItem = { id: number; stock: number; available: boolean };
export type HeldStockItem = StockItem & { held: number };

export type SyncCartResult =
  | { ok: true; items: HeldStockItem[] }
  | { ok: false; error: string };

// ---------- Carrito (vive en el navegador, localStorage) ----------
export type CartLine = {
  lineId: string; // id local, para editar/borrar una línea concreta
  productId: number;
  qty: number;
  removed: string[];
  added: string[];
  notes: string;
};

export type CheckoutDraft = {
  customerName: string;
  tableLabel: string; // viene de ?mesa= del QR, editable
  payment: PaymentMethod;
  transferName: string;
};

// Payload que el celular manda a placeOrderAction
export type PlaceOrderInput = {
  holdSession?: string; // id de las reservas de este celular (ver StockItem)
  customerName: string;
  tableLabel?: string;
  payment: PaymentMethod;
  transferName?: string;
  lines: Array<{
    productId: number;
    qty: number;
    removed: string[];
    added: string[];
    notes: string;
  }>;
};

export type PlaceOrderResult =
  | { ok: true; token: string; number: number }
  | { ok: false; error: string };

export type ActionResult = { ok: true } | { ok: false; error: string };

// ---------- Pedido tal como lo ven las pantallas ----------
export type OrderLine = {
  id: number;
  productName: string;
  category: Category;
  unitPrice: number;
  qty: number;
  removed: string[];
  added: string[];
  notes: string;
};

export type StaffOrder = {
  id: number;
  number: number;
  tableLabel: string | null;
  customerName: string;
  payment: PaymentMethod;
  transferName: string | null;
  total: number;
  status: OrderStatus;
  verifiedBy: string | null;
  rejectionReason: string | null;
  claimedBy: string | null;
  createdAt: string; // ISO
  paidAt: string | null;
  claimedAt: string | null;
  readyAt: string | null;
  deliveredAt: string | null;
  lines: OrderLine[];
};

// Lo que el celular del cliente consulta con su token
export type ClientOrderView = {
  token: string;
  number: number;
  status: OrderStatus;
  customerName: string;
  payment: PaymentMethod;
  total: number;
  rejectionReason: string | null;
  claimedBy: string | null;
  createdAt: string;
  updatedAt: string;
  lines: OrderLine[];
};

export type StaffSession = { userId: number; name: string; role: StaffRole };
