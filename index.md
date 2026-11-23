# index.md — Estructura del proyecto

**pedidos-web** — App de pedidos y pagos para mozos (evento "Fiesta de Promesas").
Next.js 16 (App Router) + React 19 + Drizzle ORM (SQLite / better-sqlite3) + Tailwind CSS 4 + Zod.

## Raíz

```
.env.example          # Variables de entorno de ejemplo
AGENTS.md             # Instrucciones para agentes de código (Next.js)
TODO.md               # Tareas pendientes
README.md             # Docs base de create-next-app
index.md              # Este archivo
eslint.config.mjs     # Config de ESLint
next.config.ts        # Config de Next.js
package.json          # Scripts: dev / build / start / lint
pnpm-lock.yaml        # Lockfile (pnpm)
pnpm-workspace.yaml
tsconfig.json
next-env.d.ts
tsconfig.tsbuildinfo
session-ses_*.md      # Notas de sesión
```

## src/

```
src/
├── app/                      # App Router (rutas)
│   ├── layout.tsx            # Layout raíz
│   ├── page.tsx              # Home
│   ├── globals.css           # Estilos globales (Tailwind)
│   ├── icon.png / apple-icon.png
│   ├── robots.ts             # robots.txt
│   ├── actions.ts            # Server Actions (ver abajo)
│   ├── api/
│   │   └── events/route.ts   # GET SSE: stream de eventos en vivo
│   ├── pedir/
│   │   └── page.tsx          # Vista pública: armar y enviar pedido
│   └── mozo/                 # Área del personal (requiere login por PIN)
│       ├── layout.tsx        # Layout con tabs de staff
│       ├── page.tsx          # Panel principal (kanban de pedidos)
│       └── pagos/page.tsx    # Panel de pagos
│
├── components/               # Componentes React
│   ├── client-utils.tsx      # AutoRefresh, useLiveEvents, readLocal (helpers cliente)
│   ├── kanban-board.tsx      # Tablero kanban de pedidos (staff)
│   ├── order-form.tsx        # Formulario de pedido (cliente)
│   ├── panel.tsx             # Panel de mozo: form + kanban
│   ├── payments-panel.tsx    # Confirmación de pagos (búsqueda por código)
│   ├── pedir-client.tsx      # Cliente de la vista /pedir (persistencia local)
│   ├── pin-login.tsx         # Login por PIN
│   └── staff-tabs.tsx        # Tabs de navegación staff
│
└── lib/                      # Lógica compartida (server + tipos)
    ├── codes.ts              # Generación de códigos de pedido
    ├── config.ts             # Constantes: nombre del evento, medios de pago
    ├── db.ts                 # Conexión Drizzle + better-sqlite3
    ├── events.ts             # Pub/sub de eventos (para SSE)
    ├── format.ts             # formatMoney, optionsLabel, lineLabel
    ├── orders.ts             # Lógica de pedidos (server-only, validación Zod)
    ├── rate-limit.ts         # Rate limiting por bucket
    ├── schema.ts             # Tablas Drizzle: products, orders, order_items
    ├── session.ts            # Sesión por cookie + checkPin (server-only)
    └── types.ts              # Tipos compartidos (CatalogItem, CartLine, ...)
```

## Server Actions (`src/app/actions.ts`)

- `placeOrderAction` — registrar un pedido nuevo (rate-limited)
- `savedStateAction` — guardar/restaurar estado del cliente
- `loginAction` / `logoutAction` — sesión por PIN
- Acciones de staff (comparten el wrapper `staffAction`): entregar unidad/pedido,
  cancelar pedido, confirmar pago, ciclo de preparación

## Otros directorios

```
data/          # Base de datos SQLite (pedidos.db + wal/shm)
docs/          # Procesos BPMN (proceso-pedido.bpmn, proceso-pedido-mozos.bpmn)
public/        # Assets estáticos (logo, iconos)
scripts/
├── seed.ts    # Seed de la base
└── smoke.mts  # Test de humo
.vscode/       # Settings del editor
```

## Notas

- Área staff protegida por PIN via cookie (`src/lib/session.ts`).
- Actualización en tiempo real con SSE (`/api/events`) + `AutoRefresh` como fallback.
- El estado del pedido del cliente se persiste localmente y vía `savedStateAction`.
