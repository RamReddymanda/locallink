// Vite supplies only public, fingerprinted files and this site's HTML shell.
const files = __FILES__;
const prefix = "locallink-" + self.registration.scope;
const cacheName = prefix + __VERSION__;
const absolute = files.map(
  (file) => new URL(file, self.registration.scope).href,
);
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches.open(cacheName).then((cache) => cache.addAll(absolute)),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(prefix) && key !== cacheName)
            .map((key) => caches.delete(key)),
        ),
      ),
  ),
);
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (
    request.method !== "GET" ||
    !request.url.startsWith(self.registration.scope)
  )
    return;
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () =>
        (await caches.open(cacheName)).match(absolute[0]),
      ),
    );
  } else if (absolute.slice(1).includes(request.url)) {
    event.respondWith(
      caches
        .open(cacheName)
        .then(async (cache) => (await cache.match(request)) || fetch(request)),
    );
  }
});
