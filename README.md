# pedidos-web

App de pedidos y pagos en tiempo real para mozos — hecha para el evento **"Fiesta de Promesas"**.

## ¿Por qué?

En la fiesta de promesas hay dos largas filas: una para ordenar y pagar, y otra para retirar.

La página resuelve esto al 
- **Habilitar a los clientes a pedir desde la comodidad de sus mesas**, esto ya alivia una de las filas para que sea solo de pago, pero además se añade 
- **Enviar comprobante de transferencia + código de pedido a alguien del staff que confirma el pago**; de esta manera solo van al mostrador quienes pagan en efectivo.
- **Añadir notificaciones en vivo**: La otra fila se elimina al introducir un sistema que notificaciones en la misma página, que avisa cuando un pedido está listo, parcial o totalmente, y que podés ir a retirarlo!.

## Cómo funciona

### Diagrama de clientes

![diagrama clientes](./docs/flujo-clientes.svg)

### Diagrama de servidores

![diagrama servidores](./docs/flujo-buffet.svg)

### Flujo

1. **Cliente** — entra a [`/pedir`](http://localhost:3000/pedir), arma el carrito y envía el pedido indicando medio de pago. Recibe un **código de pedido**. El estado del carrito se persiste localmente y en el servidor, y la página muestra en vivo el avance del pedido.
2. **Pedido** — se valida con Zod y se registra vía Server Action (rate-limited). Las tablas viven en SQLite, accedidas con Drizzle ORM.
3. **Staff** — ingresa a [`/mozo`](http://localhost:3000/mozo) con login por PIN:
   - **Panel de pedidos**: tablero kanban (En espera / En preparación / Listo) para avanzar cada pedido.
   - **Panel de pagos**: separado por medio de pago (efectivo / transferencia); se busca el pedido por su código de 4 caracteres para confirmar el cobro o cancelarlo.
4. **Tiempo real** — las vistas del staff y del cliente se actualizan vía SSE ([`/api/events`](http://localhost:3000/api/events)), con `AutoRefresh` como fallback.

## Stack tecnológico

| Capa | Tecnología |
| --- | --- |
| Framework | [Next.js 16](https://nextjs.org) (App Router, Server Actions) |
| UI | [React 19](https://react.dev) + [Tailwind CSS 4](https://tailwindcss.com) |
| Base de datos | SQLite ([better-sqlite3](https://github.com/WiseLibs/better-sqlite3)) |
| ORM | [Drizzle ORM](https://orm.drizzle.team) |
| Validación | [Zod](https://zod.dev) |
| Lenguaje | TypeScript 5 |
| Gestor de paquetes | [pnpm](https://pnpm.io) |

## Cómo empezar

Prerrequisitos: [Node.js](https://nodejs.org) y [pnpm](https://pnpm.io).

```bash
# 1. Instalar dependencias
pnpm install

# 2. Configurar variables de entorno
cp .env.example .env
# STAFF_PIN = PIN del staff (ej.: 2468)
# DB_PATH   = ruta de la base SQLite (opcional; default: ./data/pedidos.db)

# 3. Cargar datos de ejemplo (catálogo de productos)
pnpm exec tsx scripts/seed.ts

# 4. Levantar el servidor de desarrollo
pnpm run dev
```

Abrí [http://localhost:3000](http://localhost:3000) en tu navegador. Rutas principales:

- `/pedir` — vista pública para armar y enviar un pedido.
- `/mozo` — panel del staff (kanban de pedidos + pagos), protegido por PIN.

## Comandos

| Comando | Descripción |
| --- | --- |
| `pnpm run dev` | Servidor de desarrollo |
| `pnpm run build` | Build de producción |
| `pnpm run start` | Servidor de producción |
| `pnpm run lint` | ESLint |
| `pnpm exec tsx scripts/seed.ts` | Seed de la base de datos |
| `pnpm exec tsx scripts/smoke.mts` | Test de humo |

## Estructura del proyecto

```
src/
├── app/                      # App Router (rutas)
│   ├── actions.ts            # Server Actions (pedidos, login, staff)
│   ├── api/events/route.ts   # GET SSE: stream de eventos en vivo
│   ├── pedir/page.tsx        # Vista pública: armar y enviar pedido
│   └── mozo/                 # Área del personal (requiere PIN)
│       ├── page.tsx          # Panel principal (kanban de pedidos)
│       └── pagos/page.tsx    # Panel de pagos
├── components/               # Componentes React
│   ├── order-form.tsx        # Formulario de pedido (cliente)
│   ├── pedir-client.tsx      # Cliente de /pedir (persistencia local)
│   ├── kanban-board.tsx      # Tablero kanban de pedidos (staff)
│   ├── payments-panel.tsx    # Confirmación de pagos
│   ├── pin-login.tsx         # Login por PIN
│   └── client-utils.tsx      # AutoRefresh, useLiveEvents (SSE)
└── lib/                      # Lógica compartida (server + tipos)
    ├── orders.ts             # Lógica de pedidos (server-only, Zod)
    ├── schema.ts             # Tablas Drizzle: products, orders, order_items
    ├── db.ts                 # Conexión Drizzle + better-sqlite3
    ├── events.ts             # Pub/sub de eventos (para SSE)
    ├── session.ts            # Sesión por cookie + checkPin
    └── config.ts             # Constantes: nombre del evento, medios de pago
```

Otros directorios:

```
data/     # Base de datos SQLite (pedidos.db + wal/shm)
docs/     # Diagramas de flujo y procesos BPMN
scripts/  # Seed de la base y test de humo
```

## Roadmap
### Completado
- [x] Panel de staff con vista kanban (columnas En espera / En preparación / Listo)
- [x] Actualización en tiempo real vía SSE con `AutoRefresh` como fallback
- [x] Persistencia local + en servidor del estado del pedido del cliente
- [x] Simplificación panel de pagos: buscador por código de 4 caracteres en vez de mostrar todas las tarjetas

### Activo
- [ ] Mejoras del panel de staff
  - [ ] Gestión visual en el tablero kanban (<span style="display: inline-block; width: 10px; height: 10px; background-color: yellow;"></span> = mayonesa, <span style="display: inline-block; width: 10px; height: 10px; background-color: red; border-radius: 50%;"></span>= tomate, etc. Y/o usar emojis: 🍅,🥬)
  - [ ] Eliminar botones de kanban y que las tarjetas sean "arrastrables". (Esperando análisis)

### Planeado
- [ ] Recopilación de datos para posterior análisis:
  - [ ] Marcas de tiempo: Cuándo ingresó la orden; cambio de estado (en espera, preparando, listo).
- [ ] Comprobante de transferencia: adjuntarlo desde la página para confirmar pagos (idea abierta, por decidir)
- [ ] Creación de tutoriales para enseñar a usar la página.

## Contribuir

1. Hacé un fork y creá una rama para tu cambio: `git checkout -b mi-mejora`.
2. Asegurate de que pase el linter: `pnpm run lint`.
3. Si cambiás el schema de la base (`src/lib/schema.ts`), regenerá el seed y probá con una base limpia.
4. Abrí un Pull Request describiendo el cambio.

> Convenciones de Next.js de este proyecto están en [`AGENTS.md`](./AGENTS.md); la estructura detallada y notas internas, en [`index.md`](./index.md).

## Autor

<!-- TODO: completar con nombre y GitHub -->

Hecho con [Next.js](https://nextjs.org) — proyecto inicializado con [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).
