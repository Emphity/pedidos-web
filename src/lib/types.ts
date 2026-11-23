export type CatalogItem = {
  id: number;
  name: string;
  description: string;
  price: number;
  category: string;
  toppings: string[];
  stock: number;
  available: boolean;
};

export type CartLine = {
  productId: number;
  qty: number;
  options: Record<string, boolean>;
};

export type PanelItem = {
  id: number;
  orderId: number;
  productName: string;
  category: string;
  unitPrice: number;
  qty: number;
  ready: boolean;
  started: boolean;
  deliveredQty: number;
  options: Record<string, boolean>;
};

export type PanelOrder = {
  id: number;
  code: string;
  payment: string;
  paid: boolean;
  cancelled: boolean;
  items: PanelItem[];
  totalOrdered: number;
  totalDelivered: number;
  fullyDelivered: boolean;
  fullyReady: boolean;
};

export type PanelLine = {
  id: number;
  orderId: number;
  orderCode: string;
  productName: string;
  category: string;
  qty: number;
  ready: boolean;
  started: boolean;
  deliveredQty: number;
  options: Record<string, boolean>;
};

// Resultado de buscar un pedido por código para el panel de pagos:
// distingue pendientes de cobro de inexistentes, cobrados o cancelados.
export type PaymentLookup =
  | { status: "pendiente"; order: PanelOrder }
  | { status: "pagado" }
  | { status: "cancelado" }
  | { status: "inexistente" };

export type ClientOrderState = {
  active: boolean;
  paid: boolean;
  started: boolean;
  fullyReady: boolean;
  readyItems: string[];
  preparingItems: string[];
};

export type PlacesModule = typeof import("@/lib/orders");
