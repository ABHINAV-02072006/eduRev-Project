// REVALANCHE service worker (docs/modules/pwa.md). Deliberately small: it only shows a friendly offline page when a
// page can't load. It never caches pages, API answers or anyone's data, so nothing stale or private stays on the device.
// Bump VERSION when offline.html or the icons change.
const VERSION = "v1";
const CACHE = `revalanche-offline-${VERSION}`;
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("revalanche-") && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  // Only page navigations; API calls (another origin), scripts and images go straight to the network as usual
  if (request.method !== "GET" || request.mode !== "navigate") return;
  event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
});
