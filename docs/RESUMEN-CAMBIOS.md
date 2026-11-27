# Resumen de cambios — preparación para la Fiesta de Promesas

Todo lo que se hizo en esta etapa (27/11/2026), en orden. Nada está
commiteado todavía.

## 0. Error de la base que cortaba el seguimiento de pedidos

- **Problema:** el celular del cliente no podía seguir su pedido; el servidor
  repetía `operator does not exist: text = uuid`.
- **Causa:** en Supabase la columna `orders.token` había quedado como `text`,
  mientras el repo la declaraba `uuid`.
- **Arreglo:** el código compara el token como texto (funciona con cualquiera
  de los dos tipos) y la **migración 003** devolvió la columna a `uuid`. Se
  corrigieron también "reenviar transferencia" y "cancelar mi pedido", que
  tenían el mismo error escondido.

## 1. Velocidad y estabilidad

- **Diagnóstico:** la lentitud no era de Next.js (~2 ms por pedido) sino de la
  distancia a la base: Supabase está en Oregon y cada consulta tarda ~240 ms.
  Por eso **no se migró a Express**: no cambiaba nada.
- **Foto compartida de pedidos activos:** cientos de celulares preguntando por
  su pedido se responden con **una sola consulta** (antes, una por celular).
  Medido: 200 celulares a la vez en 0,24 s (antes 2,6 s).
- **Consultas automáticas solo de respaldo:** con el canal en vivo funcionando,
  las pantallas consultan cada 30–60 s en vez de cada 4–8 s; si se corta,
  vuelven al ritmo rápido.
- **Indicador real de conexión:** la barra del staff muestra En vivo /
  Reconectando / Sin conexión, y el cliente ve un aviso si pierde señal.

## 2. Plan de contingencia (si se cae la app)

- **Hoja imprimible** (`/staff/contingencia`): pasos por puesto, carta con
  precios y talones numerados en papel.
- **Carga de pedidos en papel** (Finanzas → Cargar pedidos en papel): cuando
  vuelve la app, cada talón se carga y va a cocina o queda como entregado;
  descuenta stock y queda registrado quién lo cargó.
- **Estado del sistema** para el admin y `/api/health` para monitorear.
- **Migración 004:** la base rechaza pedidos vacíos o con cantidades
  inválidas y suma la función de carga manual.
- Guía completa en `docs/CONTINGENCIA.md`.

## 3. Prueba de estrés y migración a Prisma

- **Script de estrés** (`pnpm stress`): simula la noche completa — cientos de
  celulares pidiendo a la vez, siguiendo su pedido y escuchando el canal en
  vivo, y el staff llevando todo a entregado. Limpia lo que crea, no corre si
  hay pedidos reales en curso y respeta el stock vendido.
- **Hallazgo clave:** con 20 clientes fallaban 7 pedidos por el tope de ~15
  conexiones de Supabase en modo sesión. Se pasó al **modo transacción**.
- **Migración a Prisma:** el acceso a datos usa Prisma 7 (esquema leído de
  Supabase en `prisma/schema.prisma`), manteniendo una sola ida y vuelta a la
  base por operación. Se quitó la librería anterior (`postgres`).
- **Resultado final:** 200 pedidos simultáneos en 1,7 s, 0 errores; el aviso
  en vivo llega a los 200 celulares en ~1,2 s. Detalle en
  `docs/PRUEBA-ESTRES.md`.

## 4. Administración

- **Panel de admin** (`/admin`):
  - **Carta y stock:** crear y editar productos, reponer (+10, +50 o a mano),
    ocultar, avisos de "Agotado" y "Queda poco", y unidades vendidas.
  - **Accesos:** cada persona con su PIN; agregar, cambiar PIN y desactivar.
    El PIN no se puede repetir y desactivar a alguien le corta la sesión al
    instante.
  - **Caja:** por efectivo y transferencia, ventas, devuelto, cobrado de más,
    pendiente y **"Debería haber"**.
- **Diferencias de plata en Finanzas:** calculadora de vuelto al aceptar un
  pago en efectivo, botón "Diferencia de plata" (devolver / nos debe) y panel
  de pendientes para marcarlas como resueltas.
- **Migración 005:** tabla de diferencias de plata.

## 5. Cocina en el televisor

- **Vista `/cocina/tv`** para la tele grande, solo lectura y sin scroll:
  - "Para preparar": total de cada producto pendiente (ej. 22 × Empanada).
  - Por tomar (el más viejo primero, marcado "Siguiente"), En preparación con
    un carril por cocinero, y Listos.
  - Colores por demora: dorado desde 8 min, rojo desde 12 min.
  - Aviso sonoro y destaque de pedidos nuevos.
  - Se ajusta sola a la cantidad de pedidos.
- La pantalla de cocina de la tablet suma el mismo resumen "Para preparar".

## 6. Página de inicio interactiva

- **Portada** (`/`):
  - Si ya pediste desde ese celular, tu pedido aparece arriba con su estado.
  - Cocina en vivo: pedidos en cola, tiempo de espera estimado y números
    listos para retirar.
  - "Cómo funciona" en 3 pasos que se tocan o deslizan, con un celular de
    ejemplo.
  - Carta del día con precios y agotados, y preguntas frecuentes.
  - Respeta la mesa del QR (`/?mesa=5`).
- **Guía de primera visita en `/pedir`** (3 pasos) y botón "?" para volver a
  verla.

## 7. Revisión final

Una revisión completa encontró 9 problemas y se corrigieron todos:

- diferencia de plata anotada dos veces al reintentar;
- desactivar a alguien no le cortaba la sesión;
- PIN repetido al reactivar usuarios o al dar de alta dos a la vez;
- la portada podía saturar la base con mucha gente mirándola;
- la prueba de estrés podía pisar el stock real;
- carga en papel con "Ya se entregó" marcado por defecto;
- la URL de Supabase sin puerto no usaba el modo de muchas conexiones;
- el canal en vivo no reintentaba solo si fallaba al conectar.

## 8. Limpieza de la base

- Se borraron los 9 pedidos de prueba (con su auditoría).
- **Todo el stock quedó en 0**, a la espera de cargar la carta real.
- La numeración arranca de nuevo en **Nº 1**.

## Cambios en la base de datos (Supabase)

| Migración | Qué hace |
| --- | --- |
| 003 | `orders.token` vuelve a ser `uuid` |
| 004 | Validaciones de pedidos, carga manual en papel, auditoría con el nombre real |
| 005 | Tabla de diferencias de plata y permisos del panel de admin |

## Pendiente antes de la fiesta

1. **Cargar la carta y el stock reales** en Admin → Carta y stock (todo está
   en 0, así que la carta se ve "Agotado").
2. **Completar los datos de transferencia** en
   `src/components/cliente/pago-info.ts` (si no, solo se acepta efectivo).
3. **Revisar las pantallas del staff con PIN:** finanzas (diferencias y
   vuelto), carga en papel, admin y cocina en la TV. Todo el staff tiene que
   volver a entrar una vez con su PIN.
4. **Cargar a cada persona del staff** con su propio PIN en Admin → Accesos.
5. **Imprimir la hoja de contingencia** y los talones.
6. **Generar los QR por mesa** con `/pedir?mesa=N`.
7. **Recomendado:** mover la base a São Paulo (`sa-east-1`) para bajar cada
   consulta de ~240 ms a ~30–40 ms.
8. **Commitear** los cambios.
