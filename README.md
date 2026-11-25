# pedidos-web

App de pedidos en tiempo real para el evento **"Fiesta de Promesas"**. No hay mozos: cada mesa tiene un QR, la gente pide desde el celular y retira en el mostrador cuando su número está listo.

## ¿Por qué?

En la fiesta había dos filas largas: una para pedir y pagar, y otra para retirar. Con esta app:

- **Se pide desde la mesa**: se escanea el QR, se arma el pedido (qué lleva y qué no cada comida, más las bebidas) y se envía. No hay que crear una cuenta.
- **Finanzas verifica el pago**: si es transferencia, el cliente escribe el nombre del titular y finanzas lo busca en el home banking. Al efectivo se lo cobra en la mesa de finanzas.
- **Aviso en el celular**: cuando la cocina marca el pedido como listo, al cliente le llega el aviso con su número para retirarlo en el mostrador.

## Guía rápida para el evento (sin tecnicismos)

### Qué es

Una página web que se abre desde el celular, sin descargar nada y sin crear una cuenta. Cada mesa tiene un código QR: la persona lo escanea, elige qué quiere comer y tomar, paga y espera a que su número aparezca como listo.

### El recorrido de un pedido

1. **En la mesa** — La persona escanea el QR, elige la comida y la bebida. En cada plato puede **sacar ingredientes** ("sin cebolla"), **sumar extras** ("con cheddar") y dejar una aclaración ("bien cocida"). Pone su nombre y elige cómo paga.
2. **Recibe un número** — Al enviar el pedido, el celular le muestra un ticket con su **número de pedido** (por ejemplo, Nº 12).
3. **Finanzas confirma el pago** — Si paga en efectivo, se acerca a la mesa de finanzas a pagar. Si transfiere, escribe el nombre de quien hace la transferencia y finanzas lo busca en el home banking. Cuando el pago está confirmado, el pedido pasa a la cocina.
4. **La cocina lo prepara** — En la TV de la cocina el pedido aparece en **"Por tomar"**. Quien lo va a preparar lo toma con su nombre, y pasa a **"En preparación"** con ese nombre bien visible, así nadie lo hace dos veces.
5. **Está listo** — La cocina lo marca como listo. En el celular de la persona aparece **"Tu pedido Nº 12 está listo"**, con vibración y sonido, y el número se ve en la TV del mostrador.
6. **Lo retira** — Va al mostrador, dice su número y se lo entregan.

Si recarga la página o toca "atrás" sin querer, **no pierde nada**: el celular recuerda lo que estaba eligiendo y el pedido que está esperando.

### Quién hace qué

| Puesto | Qué pantalla usa | Qué hace |
| --- | --- | --- |
| **Gente en las mesas** | El celular (QR de la mesa) | Pide, paga y sigue su pedido |
| **Finanzas** | Notebook o tablet en `/finanzas` | Cobra el efectivo y verifica las transferencias. Puede marcar productos como agotados |
| **Cocina** | TV + una compu en `/cocina` | Toma los pedidos con su nombre y los marca listos |
| **Mostrador** | Celular, tablet o compu en `/mostrador` | Entrega los pedidos listos |
| **TV del mostrador** | Cualquier TV en `/pantalla` | Muestra los números listos para retirar (no hace falta PIN) |

Cada puesto entra en `/staff` con **su propio PIN** de 6 dígitos. El PIN de administración abre todas las pantallas.

### Antes de la fiesta

- [ ] Cargar los datos para transferir (alias, CBU, titular y banco) en `src/components/cliente/pago-info.ts`. Mientras falten, la página solo acepta pago en efectivo.
- [ ] Imprimir un QR por mesa que apunte a `https://<tu-dominio>/pedir?mesa=1`, `?mesa=2`, etc.
- [ ] Revisar la carta, los precios y el stock.
- [ ] Repartir los PINs: uno a finanzas, uno a cocina y uno al mostrador.
- [ ] Probar el recorrido completo con un celular real, de la mesa a la entrega.
- [ ] Dejar abiertas las pantallas: `/cocina` en la TV de la cocina y `/pantalla` en la TV del mostrador.

### Si algo sale mal

- **Una transferencia no aparece:** finanzas toca "Rechazar" y elige el motivo. La persona lo ve en su celular, puede corregir el nombre del titular y volver a enviar.
- **Alguien tomó un pedido por error en la cocina:** se toca "Soltar" y vuelve a "Por tomar".
- **Se entregó un pedido por error en el mostrador:** se toca "Deshacer".
- **Se acabó un producto:** finanzas lo marca como agotado en el panel "Carta" y deja de aparecer para pedir.
- **Hay que anular un pedido:** finanzas lo cancela desde "Más", y el stock vuelve a la carta.

## Cómo funciona (técnico)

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
- [x] El stock vuelve a la carta al rechazar o cancelar un pago
- [x] Confirmación antes de aceptar pagos en efectivo o con el atajo `A`

### Planeado
- [ ] Web Push para avisar aunque el navegador del cliente esté cerrado
- [ ] Tutoriales para el staff

Ver los pendientes detallados en [`TODO.md`](./TODO.md).

## Contribuir

1. Creá una rama para tu cambio: `git checkout -b mi-mejora`.
2. Asegurate de que pasen `pnpm lint` y `pnpm build`.
3. Si cambiás la base, agregá una migración nueva en `db/migrations/` (no edites las ya aplicadas) y corré `pnpm db:migrate`.
4. Abrí un Pull Request describiendo el cambio.

> Las convenciones de Next.js de este proyecto están en [`AGENTS.md`](./AGENTS.md).
