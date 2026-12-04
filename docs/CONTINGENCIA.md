# Plan de contingencia

Qué hacer si **la app se cae** durante la fiesta. La base de datos es una sola
(Supabase) y no se toca: lo que se reemplaza mientras tanto es la app, con papel.

La hoja para imprimir con los pasos por puesto, la carta con precios y los
talones en papel está en **Staff → Plan de contingencia** (`/staff/contingencia`).
Imprimila antes del evento.

## Antes de la fiesta

1. Imprimí la hoja de contingencia: pasos, carta y unas 3 tandas de talones
   (botón "Siguiente tanda de talones").
2. Dejá a mano lapiceras, una caja para el efectivo y los talones.
3. El admin abre **Staff** y mira la tarjeta **Estado del sistema**: "Base de
   datos OK" y la respuesta en verde.

## Cómo se nota que algo anda mal

| Qué pasa | Cómo se nota | Qué hacer |
| --- | --- | --- |
| Se corta un rato la señal de un celular | Aviso "Sin conexión" en la página del cliente; en el staff, punto ámbar o rojo | Nada: se reconecta solo y se pone al día. |
| La app no carga o da error en todos lados | Ninguna pantalla abre, o las acciones fallan seguido | Pasar a papel (abajo). |
| La app anda pero la base no responde | Tarjeta de estado en rojo: "La base no responde" | Pasar a papel hasta que vuelva a estar en verde. |

Regla simple: **si en 2 minutos no se arregla, se pasa a papel**. Es mejor
seguir vendiendo en papel que tener una fila esperando.

## Pasar a papel

1. **Caja:** toma el pedido en un talón, cobra y le da al cliente el
   comprobante cortable con el número de talón (P-001, P-002…).
2. **Cocina:** cocina en orden de talón.
3. **Mostrador:** llama por número de talón.
4. **Cuando vuelve la app:** el admin confirma en Staff que el estado esté
   en verde y avisa a cada puesto. Después, en Finanzas → **Cargar pedidos en
   papel**, se carga cada talón:
   - **Ya se entregó** si se sirvió en papel (queda registrada la venta y se
     descuenta el stock);
   - **Mandar a cocina** si todavía no se preparó.

   Hasta que estén todos cargados, la cocina sigue con el papel.

## Monitoreo

`/api/health` responde `200` si la app y la base andan y `503` si la base no
responde. Se puede dejar un monitor externo gratuito (por ejemplo UptimeRobot)
consultándolo cada minuto para enterarse antes que la gente.
