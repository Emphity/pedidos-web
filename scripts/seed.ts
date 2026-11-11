import { db } from "../src/lib/db";
import { products } from "../src/lib/schema";

const MENU = [
  {
    name: "Empanada de carne",
    description: "Carne cortada a cuchillo con cebolla y huevo",
    price: 1500,
    toppings: [] as string[],
    stock: 80,
    available: true,
  },
  {
    name: "Empanada de jamón y queso",
    description: "Jamón natural y quesos saborizados",
    price: 1500,
    toppings: [] as string[],
    stock: 60,
    available: true,
  },
  {
    name: "Empanada de humita",
    description: "Choclo cremoso con muzzarella",
    price: 1500,
    toppings: [] as string[],
    stock: 40,
    available: true,
  },
  {
    name: "Empanada de pollo",
    description: "Pollo desmenuzado con morrón y cebolla",
    price: 1500,
    toppings: [] as string[],
    stock: 0,
    available: true,
  },
  {
    name: "Pancho clásico",
    description: "Salchicha panchera y pan casero",
    price: 1800,
    toppings: ["mayonesa", "mostaza", "ketchup"],
    stock: 50,
    available: true,
  },
  {
    name: "Hamburguesa Carri",
    description: "Vacío a la parrilla con pan de hamburguesa",
    price: 3500,
    toppings: ["cheddar", "lechuga", "tomate", "cebolla"],
    stock: 25,
    available: true,
  },
  {
    name: "Choripán",
    description: "Chorizo parrillero en pan casero",
    price: 2500,
    toppings: ["criolla", "chimichurri"],
    stock: 30,
    available: true,
  },
  {
    name: "Coca-Cola 500cc",
    category: "bebida" as const,
    description: "Gaseosa embotellada fría",
    price: 1500,
    toppings: [] as string[],
    stock: 48,
    available: true,
  },
  {
    name: "Agua sin gas 600cc",
    category: "bebida" as const,
    description: "Botella pet bien fría",
    price: 1000,
    toppings: [] as string[],
    stock: 60,
    available: true,
  },
  {
    name: "Porro de cerveza",
    category: "bebida" as const,
    description: "Rubia tirada en el puesto de bebidas",
    price: 2200,
    toppings: [] as string[],
    stock: 36,
    available: true,
  },
  {
    name: "Vaso",
    category: "bebida" as const,
    description: "Para tu bebida, sin costo",
    price: 0,
    toppings: [] as string[],
    stock: 9999,
    available: true,
  },
];

const existing = db.select({ id: products.id }).from(products).limit(1).all();
if (existing.length > 0) {
  console.log("La base ya tiene productos, no se repite la semilla.");
} else {
  db.insert(products).values(MENU).run();
  console.log(`Cargados ${MENU.length} productos, incluido un agotado para la demo.`);
}
