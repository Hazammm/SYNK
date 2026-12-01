// Synk's service worker. It makes the app installable, shows web push alerts and opens Synk when one is clicked.
// Pages and API calls go to the network first. Offline, a page shows /offline.html, and a channel shows the
// messages it last loaded (saved only for that, and wiped on sign-out). Messages written offline wait in the
// page's outbox (src/features/chat/outbox.ts).
const SHELL = "synk-shell-v1", RECENT = "synk-recent";
const recentMessages = /^\/api\/channels\/[^/]+\/messages$/;
self.addEventListener("install", event => event.waitUntil(caches.open(SHELL).then(cache => cache.add("/offline.html")).then(() => self.skipWaiting())));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("message", event => { if (event.data?.type === "forget") event.waitUntil(caches.delete(RECENT)); });

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match("/offline.html")));
  } else if (recentMessages.test(url.pathname) && !url.search) {
    event.respondWith(fetch(request).then(response => {
      if (response.ok) { const copy = response.clone(); caches.open(RECENT).then(cache => cache.put(request, copy)); }
      return response;
    }).catch(async () => (await caches.match(request)) || Response.error()));
  }
});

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

// Web push: show the alert unless a Synk tab is on screen (that tab shows its own pop-up).
self.addEventListener("push", event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = {}; }
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (windows.some(client => client.visibilityState === "visible")) return;
    await self.registration.showNotification(data.title || "Synk", { body: data.body || "", icon: "/icons/icon-192.png", tag: data.url, data: { url: data.url || "/" } });
  })());
});
