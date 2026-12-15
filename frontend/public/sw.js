const CACHE = "lifeos-shell-v4";
const API_CACHE = "lifeos-api-v1";
const ROOT = new URL("./", self.registration.scope).href;
const asset = (path) => new URL(path, ROOT).href;
const SHELL = [ROOT, asset("manifest.webmanifest"), asset("icons/icon-192.png"), asset("icons/icon-512.png"), asset("icons/apple-touch-icon.png")];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== API_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  // Cross-origin API reads (Render): network-first with cache fallback so
  // dashboards, tasks, habits etc. remain available fully offline.
  if (url.pathname.includes("/api/") && url.origin !== location.origin) {
    event.respondWith(
      fetch(request)
        .then((resp) => {
          if (resp.ok) {
            const copy = resp.clone();
            caches.open(API_CACHE).then((cache) => cache.put(request, copy));
          }
          return resp;
        })
        .catch(() => caches.match(request)),
    );
    return;
  }

  if (url.origin !== location.origin) return;
  if (url.pathname.includes("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((resp) => {
          const copy = resp.clone();
          caches.open(CACHE).then((cache) => cache.put(ROOT, copy));
          return resp;
        })
        .catch(() => caches.match(ROOT))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request).then((resp) => {
          if (resp.ok) {
            const copy = resp.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return resp;
        })
    )
  );
});

self.addEventListener("push", (event) => {
  let payload = { title: "LifeOS reminder", body: "", url: "/" };
  try {
    if (event.data) payload = { ...payload, ...event.data.json() };
  } catch {
    /* keep defaults */
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: asset("icons/icon-192.png"),
      badge: asset("icons/icon-192.png"),
      tag: payload.tag || "lifeos",
      data: { url: payload.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || "/", ROOT).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.navigate(target);
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
      return undefined;
    }),
  );
});
