export type CatalogItem = {
  id: number;
  name: string;
  description: string;
  price: number;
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
  productName: string;
  unitPrice: number;
  qty: number;
  deliveredQty: number;
  options: Record<string, boolean>;
};

export type PanelOrder = {
  id: number;
  code: string;
  customer: string;
  tableSection: string;
  tableNumber: string;
  payment: string;
  cancelled: boolean;
  items: PanelItem[];
  totalOrdered: number;
  totalDelivered: number;
  fullyDelivered: boolean;
};

export type PlacesModule = typeof import("@/lib/orders");
