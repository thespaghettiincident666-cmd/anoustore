const CACHE_NAME = "anou-store-shell-v5";
const PRODUCT_IMAGE_CACHE = "anou-store-product-images-v1";
const MAX_CACHED_PRODUCT_IMAGES = 160;
const APP_SHELL = ["./", "./manifest.webmanifest", "./icon.svg"];
const ALLOWED_CACHES = [CACHE_NAME, PRODUCT_IMAGE_CACHE];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => !ALLOWED_CACHES.includes(key)).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  const storagePrefix = "/storage/v1/object/public/product-images/";

  if (request.method === "GET" && url.hostname === "tsipbzqgumnhtxkrrtfh.supabase.co" && url.pathname.startsWith(storagePrefix)) {
    event.respondWith((async () => {
      const cache = await caches.open(PRODUCT_IMAGE_CACHE);

      // Prefer the copy deployed with the shop on Render. This avoids sending
      // repeat product-photo traffic through Supabase Storage.
      const relativePath = url.pathname.slice(storagePrefix.length);
      const safePath = relativePath.split("/").map(part => encodeURIComponent(decodeURIComponent(part))).join("/");
      const localUrl = new URL("product-images/" + safePath, self.registration.scope);

      try {
        const localResponse = await fetch(localUrl, { method: "GET", credentials: "same-origin" });
        if (localResponse && localResponse.ok) {
          await cache.put(request, localResponse.clone());
          return localResponse;
        }
      } catch (_) {
        // If the image has not been mirrored yet, fall back to Supabase.
      }

      const cached = await cache.match(request);
      if (cached) return cached;

      const response = await fetch(request);
      if (response && response.ok) {
        await cache.put(request, response.clone());
        const keys = await cache.keys();
        if (keys.length > MAX_CACHED_PRODUCT_IMAGES) await cache.delete(keys[0]);
      }
      return response;
    })());
    return;
  }

  if (request.method !== "GET" || request.mode !== "navigate") return;

  event.respondWith(
    fetch(request)
      .then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put("./", copy));
        }
        return response;
      })
      .catch(() => caches.match("./"))
  );
});
