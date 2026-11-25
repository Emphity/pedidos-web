// Service worker mínimo: solo sirve para mostrar notificaciones del pedido
// y enfocar/abrir /pedir al tocarlas. No cachea nada.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of all) {
        if (new URL(client.url).pathname.startsWith("/pedir") && "focus" in client) {
          return client.focus();
        }
      }
      return self.clients.openWindow("/pedir");
    })(),
  );
});
