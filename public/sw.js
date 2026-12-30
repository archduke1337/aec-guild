/* Minimal offline shell. Never cache application responses, private pages, API, or RSC. */
const CACHE = "aec-guild-shell-v4";
const OFFLINE = "/offline.html";
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request(OFFLINE,{credentials:"omit",cache:"reload"}))));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((key) => key.startsWith("aec-guild-shell-") && key !== CACHE).map((key) => caches.delete(key)))
  ));
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || request.mode !== "navigate" || url.origin !== self.location.origin) return;
  const restricted = ["/workspace", "/portal", "/api", "/auth", "/admin"];
  if (restricted.some((path) => url.pathname === path || url.pathname.startsWith(path + "/"))) return;
  if (request.headers.has("Authorization") || request.headers.has("RSC") || request.headers.has("Next-Router-Prefetch") || url.searchParams.has("_rsc")) return;
  // Do not intercept authenticated page navigation or API calls. Network response is never cached.
  event.respondWith(fetch(request).catch(async () => (await (await caches.open(CACHE)).match(OFFLINE)) || Response.error()));
});
