# Prueba de estrés

Simulación de la noche completa contra la base real (Supabase) y la versión de
producción de la app (`next build` + `next start`), corrida el 27/11/2026.

Cómo repetirla (con la app corriendo):

```powershell
$env:STRESS_URL = "http://localhost:3000"; pnpm stress 50 100 200
```

El script crea pedidos de prueba con el nombre `zz-estres` y al terminar los
borra, deja el stock exacto y vuelve atrás el contador de números de pedido.

## Qué simula, por nivel

1. N celulares con la página abierta y el canal en vivo conectado.
2. Los N cargan la carta y **piden en el mismo instante**.
3. Todos consultan su pedido a la vez; se refrescan la TV y el estado.
4. Finanzas acepta un pago y se mide cuánto tarda el aviso en llegar a los N.
5. El staff (1 en finanzas, 3 en cocina, 1 en mostrador) lleva todos los
   pedidos hasta "entregado".

## Resultados (base en Supabase, versión final con Prisma)

| | 50 clientes | 100 clientes | 200 clientes |
| --- | --- | --- | --- |
| Pedidos creados | 50/50 | 100/100 | 200/200 |
| Tiempo hasta crear todos | 1,9 s | 1,0 s | 1,7 s |
| Espera típica al pedir (p50) | 1,7 s | 0,6 s | 1,0 s |
| Espera más larga al pedir | 1,9 s | 1,0 s | 1,7 s |
| Celulares que recibieron el aviso en vivo | 50/50 | 100/100 | 200/200 |
| Tiempo del aviso en vivo | 0,7 s | 1,0 s | 1,2 s |
| Errores en total | 0 | 0 | 0 |

Cada acción del staff (aceptar, tomar, listo, entregar) tarda ~240 ms aunque
haya 200 pedidos en juego. El límite real de la noche es la gente, no el
sistema: con 3 personas en cocina salen ~2,5 pedidos por segundo de pantalla.

El nivel de 50 tarda más que el de 100 porque incluye abrir las conexiones a
la base (~2 s la primera vez); después quedan abiertas.

## Lo que encontró la prueba y se corrigió

- **Pedidos rechazados por falta de conexiones.** El pooler de Supabase en modo
  sesión (puerto 5432) permite ~15 conexiones en total. En la primera prueba,
  con 20 clientes, fallaron 7 pedidos. Ahora la app usa el modo transacción
  (6543), donde cada conexión ocupa la base solo lo que dura la consulta: con
  200 pedidos a la vez no falla ninguno.
- **Espera alta en picos con Prisma.** El driver de Prisma (`pg`) manda una
  consulta por vez por conexión: con 8 conexiones, el último de 200 pedidos
  esperaba 12 s. Con el modo transacción y 30 conexiones, 1,7 s.
- **Falsa alarma de "base caída".** Bajo carga, el chequeo de `/api/health`
  esperaba en la fila detrás de los pedidos y daba 503. Se amplió el margen y
  con más conexiones ya no pasa (0 errores con 200 clientes).

## Lo que no cubre

- La red Wi-Fi o los datos móviles del lugar: los celulares de la prueba son
  simulados desde una sola compu.
- Publicar la app en varias instancias (por ejemplo Vercel): con el modo
  transacción no debería haber problema de conexiones, pero el canal en vivo
  usa una conexión en modo sesión por instancia.
