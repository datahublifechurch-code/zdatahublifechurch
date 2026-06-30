// LifeChurch Hub service worker — enables installability and caches the app
// shell so the Gate Keeper keeps a responsive UI even on a flaky connection.
// (Full offline attendance sync is a Phase 2 capability.)

const CACHE = "lchub-v1";
const SHELL = ["/", "/sign-in", "/dashboard", "/gate", "/manifest.webmanifest", "/icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // Never cache API calls — they must hit the network (attendance is live).
  if (url.pathname.startsWith("/api/")) return;

  // Network-first for navigation, falling back to cache (offline shell).
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(request, copy));
          return res;
        })
        .catch(() => caches.match(request).then((r) => r || caches.match("/"))),
    );
    return;
  }

  // Cache-first for static assets.
  event.respondWith(caches.match(request).then((cached) => cached || fetch(request)));
});
