# pedidos-web

App de pedidos en tiempo real para el evento **"Fiesta de Promesas"**. No hay mozos: cada mesa tiene un QR, la gente pide desde el celular y retira en el mostrador cuando su número está listo.

## ¿Por qué?

En la fiesta había dos filas largas: una para pedir y pagar, y otra para retirar. Con esta app:

- **Se pide desde la mesa**: se escanea el QR, se arma el pedido (qué lleva y qué no cada comida, más las bebidas) y se envía. No hay que crear una cuenta.
- **Finanzas verifica el pago**: si es transferencia, el cliente escribe el nombre del titular y finanzas lo busca en el home banking. Al efectivo se lo cobra en la mesa de finanzas.
- **Aviso en el celular**: cuando la cocina marca el pedido como listo, al cliente le llega el aviso con su número para retirarlo en el mostrador.

## Cómo funciona

```mermaid
flowchart LR
  QR["Mesa · QR<br/>/pedir?mesa=N"] -->|Enviar pedido| F["Finanzas<br/>/finanzas"]
  F -->|Aceptar pago| C1["Cocina · Por tomar<br/>/cocina"]
  F -->|Rechazar| R["Cliente corrige<br/>el titular"]
  R --> F
  C1 -->|Tomar pedido con nombre| C2["Cocina · En preparación"]
  C2 -->|Soltar| C1
  C2 -->|Marcar listo| M["Mostrador<br/>/mostrador + /pantalla"]
  M -->|Entregar| E["Entregado"]
  M -.->|Aviso al celular| QR
```

### Estados de un pedido

| Estado | Qué significa | Lo mueve |
| --- | --- | --- |
| `pendiente_pago` | Recién enviado, espera que finanzas verifique el pago | Cliente |
| `rechazado` | Finanzas no encontró el pago (el cliente puede corregir el titular y reenviar) | Finanzas |
| `en_cola` | Pagado; aparece en cocina en "Por tomar" | Finanzas |
| `en_preparacion` | Alguien de cocina lo tomó con su nombre | Cocina |
| `listo` | Está en el mostrador; se avisa al celular | Cocina |
| `entregado` | El cliente lo retiró | Mostrador |
| `cancelado` | Anulado; el stock vuelve a la carta | Finanzas / cliente |

La base de datos rechaza cualquier salto inválido (por ejemplo, de `pendiente_pago` a `listo`) y guarda cada cambio en `pedidos.order_events`. Si dos personas tocan "Tomar pedido" a la vez, solo una lo consigue.

### Pantallas

| Ruta | Quién la usa | Para qué |
| --- | --- | --- |
| `/pedir?mesa=N` | Clientes (QR de cada mesa) | Carta, personalización, pago y seguimiento del pedido |
| `/staff` | Staff | Ingreso con PIN y acceso a cada pantalla |
| `/finanzas` | Finanzas | Aceptar o rechazar pagos, marcar productos agotados |
| `/cocina` | Cocina (TV + una compu) | Pedidos "Por tomar" y "En preparación" con el nombre de quien lo tomó |
| `/mostrador` | Mostrador | Entregar pedidos listos (con deshacer) |
| `/pantalla` | TV pública junto al mostrador | Números listos para retirar |

### Lo que se guarda en el celular

El carrito, la personalización a medio hacer, los datos de pago, la vista actual y los pedidos en curso se guardan en el navegador (`localStorage`, claves `pedidos:v2:*`, más la cookie `pedidos_tokens` de respaldo). Si el cliente recarga o vuelve para atrás, sigue exactamente donde estaba.

## Stack tecnológico

| Capa | Tecnología |
| --- | --- |
| Framework | [Next.js 16](https://nextjs.org) (App Router, Server Actions) |
| UI | [React 19](https://react.dev) + [Tailwind CSS 4](https://tailwindcss.com) |
| Base de datos | Postgres en [Supabase](https://supabase.com) (schema `pedidos`) |
| Cliente SQL | [postgres.js](https://github.com/porsager/postgres) |
| Validación | [Zod](https://zod.dev) |
| Tiempo real | SSE (`/api/events`) alimentado por `LISTEN/NOTIFY` de Postgres |
| Lenguaje | TypeScript 5 |
| Gestor de paquetes | [pnpm](https://pnpm.io) |

## Cómo empezar

Prerrequisitos: [Node.js](https://nodejs.org), [pnpm](https://pnpm.io) y un proyecto de Supabase.

```bash
# 1. Instalar dependencias
pnpm install

# 2. Configurar variables de entorno (ver comentarios en .env.example)
cp .env.example .env

# 3. Crear schema, tablas, rol de la app y permisos
pnpm db:migrate

# 4. Cargar la carta y los usuarios del staff
pnpm db:seed

# 5. (Opcional) Probar el flujo completo contra la base
pnpm db:smoke

# 6. Levantar el servidor de desarrollo
pnpm dev
```

### Variables de entorno

| Variable | Para qué |
| --- | --- |
| `DATABASE_ADMIN_URL` | Conexión con el usuario `postgres` de Supabase (Session pooler, puerto 5432). Solo para migrar y cargar datos. |
| `PEDIDOS_APP_PASSWORD` | Contraseña que la migración le asigna al rol `pedidos_app`. |
| `DATABASE_URL` | Conexión de la app: mismo host, usuario `pedidos_app.<project-ref>` y esa contraseña. |
| `SESSION_SECRET` | Secreto largo para firmar la sesión del staff (obligatorio en producción). |
| `PIN_ADMIN`, `PIN_FINANZAS`, `PIN_COCINA`, `PIN_MOSTRADOR` | PIN de cada usuario del staff. Usá 6 dígitos distintos entre sí. |
| `STAFF_PIN` | Opcional: PIN de respaldo para los roles que no tengan el suyo. |

## Comandos

| Comando | Descripción |
| --- | --- |
| `pnpm dev` | Servidor de desarrollo |
| `pnpm build` | Build de producción |
| `pnpm start` | Servidor de producción |
| `pnpm lint` | ESLint |
| `pnpm db:migrate` | Aplica `db/migrations/*.sql` (idempotente) |
| `pnpm db:seed` | Carga la carta y los usuarios del staff |
| `pnpm db:smoke` | Prueba de humo del flujo completo (crea y borra sus datos) |

## Estructura del proyecto

```
db/migrations/              # SQL: schema, tipos, máquina de estados, roles y permisos
scripts/                    # db-migrate, seed y smoke
src/
├── app/
│   ├── actions.ts          # Server Actions (cliente y staff)
│   ├── api/events/         # SSE de eventos en vivo
│   ├── pedir/              # Cliente: carta, carrito, pago y seguimiento
│   ├── staff/              # Ingreso con PIN del staff
│   ├── finanzas/           # Verificación de pagos
│   ├── cocina/             # TV de la cocina
│   ├── mostrador/          # Entrega de pedidos
│   └── pantalla/           # TV pública de números listos
├── components/
│   ├── cliente/            # Pantallas del celular y persistencia local
│   ├── staff/              # Tableros de finanzas, cocina y mostrador
│   └── client-utils.tsx    # useLiveEvents y AutoRefresh
└── lib/
    ├── db.ts               # Conexión a Postgres
    ├── orders.ts           # Pedidos y transiciones de estado (server-only)
    ├── session.ts          # Sesión del staff firmada
    ├── pin.ts              # Hash de PINs (scrypt)
    ├── events.ts           # LISTEN/NOTIFY + pub/sub para el SSE
    ├── format.ts           # Formato de precios, estados y líneas
    └── types.ts            # Tipos compartidos (contrato servidor ↔ pantallas)
```

## Roadmap

### Completado
- [x] Pedido desde la mesa por QR, sin cuentas
- [x] Personalización: ingredientes para sacar, extras para agregar y notas
- [x] Verificación de pagos en finanzas con titular de la transferencia
- [x] Cocina con "Por tomar" / "En preparación" y nombre de quien tomó el pedido
- [x] Aviso al celular cuando el pedido está listo
- [x] Persistencia del pedido en el navegador entre recargas
- [x] Base en Postgres (Supabase) con máquina de estados y auditoría

### Planeado
- [ ] Web Push para avisar aunque el navegador del cliente esté cerrado
- [ ] Devolver stock al rechazar un pago
- [ ] Tutoriales para el staff

## Contribuir

1. Creá una rama para tu cambio: `git checkout -b mi-mejora`.
2. Asegurate de que pasen `pnpm lint` y `pnpm build`.
3. Si cambiás la base, agregá una migración nueva en `db/migrations/` (no edites las ya aplicadas) y corré `pnpm db:migrate`.
4. Abrí un Pull Request describiendo el cambio.

> Las convenciones de Next.js de este proyecto están en [`AGENTS.md`](./AGENTS.md).
