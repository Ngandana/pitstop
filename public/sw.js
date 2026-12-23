// Service worker: makes RideStack installable, shows a friendly page when
// offline, and keeps the LAST loaded Today page so the owner can still read
// who to chase when the signal drops. Only "/" is kept (never other money
// screens), it is only used when the network fails, and it is wiped the
// moment the login page is visited so a shared phone never shows old data.
const CACHE = "pitstop-offline-v2";
const TODAY_URL = "/";
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add(OFFLINE_URL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname === "/login") {
    event.waitUntil(caches.open(CACHE).then((c) => c.delete(TODAY_URL)));
  }

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (url.pathname === TODAY_URL && res.ok && !res.redirected) {
          const copy = res.clone();
          event.waitUntil(caches.open(CACHE).then((c) => c.put(TODAY_URL, copy)));
        }
        return res;
      })
      .catch(async () => {
        if (url.pathname === TODAY_URL) {
          const last = await caches.match(TODAY_URL);
          if (last) return last;
        }
        return caches.match(OFFLINE_URL);
      }),
  );
});
