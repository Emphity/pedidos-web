# Plan / pendientes

## Antes de la fiesta (obligatorio)

- [ ] **Datos de transferencia:** completar alias, CBU, titular y banco en
  `src/components/cliente/pago-info.ts`. Mientras digan "COMPLETAR…", la página
  solo acepta efectivo (lo bloquean la pantalla y el servidor).
- [ ] **QR por mesa:** generar e imprimir un QR por mesa con la URL
  `https://<dominio>/pedir?mesa=N`.
- [ ] **Publicar la app:** definir dónde se publica (Vercel u otro) y cargar ahí las
  mismas variables del `.env` (ver `.env.example`). `SESSION_SECRET` es
  obligatorio en producción.
- [ ] **Carta real:** revisar productos, precios, ingredientes, extras y stock
  (hoy está la carta de ejemplo de `scripts/seed.ts`).
- [ ] **Prueba con celulares reales:** recorrer el flujo completo (QR → pago →
  cocina → listo → entrega) con Android y iPhone, incluido el aviso de "listo".
- [ ] **Pasar `Santi` a `pedidos-fiesta`:** abrir el Pull Request y mergearlo.

## Mejoras planeadas

- [ ] **Web Push (VAPID):** hoy el aviso de "pedido listo" llega solo si la página
  sigue abierta en el celular (aunque sea en segundo plano). Con Web Push
  llegaría aunque se cierre el navegador.
- [ ] **Usar el rol `pedidos_app`:** la app hoy se conecta a la base con el usuario
  `postgres`. Para más seguridad, conectar con `pedidos_app` (solo puede leer,
  crear y actualizar pedidos, sin borrar). Ver `.env.example`.
- [ ] **Rate limit persistente:** el límite de intentos (PIN, pedidos) vive en
  memoria del servidor; si se publica con varias instancias conviene guardarlo
  en la base.
- [ ] **Tutoriales para el staff:** una hoja corta por puesto (finanzas, cocina,
  mostrador).

## Ideas abiertas

- Estadísticas al final de la noche: pedidos por hora, tiempos de cocina y
  productos más vendidos (los datos ya se guardan en `pedidos.order_events`).
- Que finanzas pueda deshacer un "Aceptar pago" hecho por error.

## Decisiones tomadas

- **En la cocina cualquiera puede soltar o marcar listo cualquier pedido.** La
  cocina comparte una sola compu y un solo PIN; el nombre de quien tomó el
  pedido sirve para organizarse, no como permiso.
- **No hay mozos.** La gente pide desde la mesa con el QR y retira en el
  mostrador con su número.
