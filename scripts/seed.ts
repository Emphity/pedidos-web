import { hashPin } from "../src/lib/pin";
import { connectAdmin } from "./_connect";

// Carta del evento + usuarios del staff. Corre con la conexión de admin
// (el rol de la app no puede insertar productos ni usuarios).

type Seed = {
  name: string;
  category?: "comida" | "bebida";
  description: string;
  price: number;
  ingredients?: string[];
  extras?: string[];
  stock: number;
};

const MENU: Seed[] = [
  {
    name: "Empanada de carne",
    description: "Carne cortada a cuchillo con cebolla y huevo",
    price: 1500,
    stock: 80,
  },
  {
    name: "Empanada de jamón y queso",
    description: "Jamón natural y quesos saborizados",
    price: 1500,
    stock: 60,
  },
  {
    name: "Empanada de humita",
    description: "Choclo cremoso con muzzarella",
    price: 1500,
    stock: 40,
  },
  {
    name: "Empanada de pollo",
    description: "Pollo desmenuzado con morrón y cebolla",
    price: 1500,
    stock: 0, // agotada, para ver ese estado en la demo
  },
  {
    name: "Pancho clásico",
    description: "Salchicha panchera y pan casero",
    price: 1800,
    extras: ["mayonesa", "mostaza", "ketchup", "papas pay"],
    stock: 50,
  },
  {
    name: "Hamburguesa Carri",
    description: "Vacío a la parrilla con pan de hamburguesa",
    price: 3500,
    ingredients: ["lechuga", "tomate", "cebolla"],
    extras: ["cheddar", "panceta"],
    stock: 25,
  },
  {
    name: "Choripán",
    description: "Chorizo parrillero en pan casero",
    price: 2500,
    extras: ["criolla", "chimichurri"],
    stock: 30,
  },
  {
    name: "Coca-Cola 500cc",
    category: "bebida",
    description: "Gaseosa embotellada fría",
    price: 1500,
    stock: 48,
  },
  {
    name: "Agua sin gas 600cc",
    category: "bebida",
    description: "Botella pet bien fría",
    price: 1000,
    stock: 60,
  },
  {
    name: "Cerveza tirada 500cc",
    category: "bebida",
    description: "Rubia tirada en el puesto de bebidas",
    price: 2200,
    stock: 36,
  },
  {
    name: "Vaso",
    category: "bebida",
    description: "Para tu bebida, sin costo",
    price: 0,
    stock: 9999,
  },
];

const STAFF = [
  { name: "Admin", role: "admin", env: "PIN_ADMIN" },
  { name: "Finanzas", role: "finanzas", env: "PIN_FINANZAS" },
  { name: "Cocina", role: "cocina", env: "PIN_COCINA" },
  { name: "Mostrador", role: "mostrador", env: "PIN_MOSTRADOR" },
] as const;

async function main() {
  const client = await connectAdmin();
  try {
    const {
      rows: [{ n }],
    } = await client.query<{ n: number }>("select count(*)::int as n from pedidos.products");
    if (n > 0) {
      console.log(`La carta ya tiene ${n} productos, no se repite.`);
    } else {
      let sort = 0;
      for (const p of MENU) {
        sort += 10;
        await client.query(
          `insert into pedidos.products
             (name, description, price, category, ingredients, extras, stock, available, sort)
           values ($1, $2, $3, $4::pedidos.categoria, $5::text[], $6::text[], $7, true, $8)`,
          [
            p.name, p.description, p.price, p.category ?? "comida",
            p.ingredients ?? [], p.extras ?? [], p.stock, sort,
          ],
        );
      }
      console.log(`Carta cargada: ${MENU.length} productos.`);
    }

    const fallback = process.env.STAFF_PIN;
    for (const u of STAFF) {
      const pin = process.env[u.env] || fallback;
      if (!pin) {
        console.warn(`! Sin ${u.env} ni STAFF_PIN: no se crea el usuario ${u.name} (${u.role}).`);
        continue;
      }
      const hash = await hashPin(pin);
      await client.query(
        `insert into pedidos.staff_users (name, role, pin_hash)
         values ($1, $2::pedidos.rol_staff, $3)
         on conflict (name, role) do update set pin_hash = excluded.pin_hash, active = true`,
        [u.name, u.role, hash],
      );
      console.log(`Usuario ${u.name} (${u.role}) listo.`);
    }
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error("El seed falló:", error instanceof Error ? error.message : "error desconocido");
  process.exit(1);
});
