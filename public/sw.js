// Synk's service worker. It makes the app installable and opens Synk when a notification is clicked.
// Pages and API calls always go to the network, so nobody sees stale or someone else's data.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin);
  if (url.origin !== self.location.origin) return; // only open Synk's own pages
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const open = windows.find(client => new URL(client.url).origin === url.origin);
    if (open) { await open.focus(); return open.navigate(url.href); }
    return self.clients.openWindow(url.href);
  })());
});
