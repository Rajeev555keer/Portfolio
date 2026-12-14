// Only the connection fallback and its icon belong in this cache.
// Leave portfolio updates, media range requests and project briefs to the browser.
const prefix = "rk-portfolio-offline-";
const version = prefix + "v5-prestore";
const fallback = "/app/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(version).then((cache) => cache.addAll([fallback, "/app/prestore-192.png"])),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(prefix) && key !== version)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode !== "navigate" && url.pathname !== "/app/prestore-192.png") return;

  event.respondWith(
    fetch(request).catch(async () => {
      const cache = await caches.open(version);
      const page = await cache.match(request.mode === "navigate" ? fallback : url.pathname);
      return page || Response.error();
    }),
  );
});
