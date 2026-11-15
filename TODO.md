# Plan / pendientes

## Gestión visual del panel de mozos — ✅ Implementado

El panel de mozos ya tiene la vista kanban (`src/components/kanban-board.tsx`):
columnas "En espera", "En preparación" y "Listo", botones grandes para avanzar
y actualización en tiempo real vía SSE (`/api/events`) con `AutoRefresh` como
fallback.

## Ideas abiertas

- Panel de pagos: mismos indicadores visuales (badges por mesa/medio de pago).
- Limpieza futura: quitar la migración legacy de `src/lib/db.ts` cuando ya no
  existan bases de datos viejas.
