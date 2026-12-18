// Only static demo assets. Farm data stays in the current tab.
const bucket = "pehle-static-1";
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin ||
      !/^\/(?:assets\/[\w.-]+\.(?:css|js)|pehle-voice\/[\w.-]+\.mp3)?$/.test(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(bucket);
    const cached = await cache.match(url.pathname, {ignoreVary: true});
    if (cached && (!self.navigator.onLine || url.pathname !== "/")) return cached;
    try { return await fetch(req); }
    catch { return cached || Response.error(); }
  })());
});
