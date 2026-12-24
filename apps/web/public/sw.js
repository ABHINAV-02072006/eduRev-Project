// REVALANCHE service worker (docs/modules/pwa.md). Deliberately small: it only shows a friendly offline page when a
// page can't load. It never caches pages, API answers or anyone's data, so nothing stale or private stays on the device.
// Bump VERSION when offline.html or the icons change.
const VERSION = "v2";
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
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  // PWA-08: the offline page's own logo (precached) falls back to the saved copy; everything else uses the network
  if (url.origin === self.location.origin && PRECACHE.includes(url.pathname) && url.pathname !== OFFLINE_URL) {
    event.respondWith(fetch(request).catch(() => caches.match(url.pathname)));
    return;
  }
  // Page navigations only; API calls (another origin), scripts and other images go straight to the network as usual
  if (request.mode !== "navigate") return;
  event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
});
