// Service worker tối giản: chỉ cache thumbnail lưới công khai, có giới hạn dung lượng.
const CACHE = "ocp-media-v2";
const MAX_ENTRIES = 200;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

async function trim(cache) {
  const keys = await cache.keys();
  const excess = keys.length - MAX_ENTRIES;
  if (excess > 0) await Promise.all(keys.slice(0, excess).map((k) => cache.delete(k)));
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || !url.pathname.startsWith("/api/media/")) return;
  const w = parseInt(url.searchParams.get("w") || "1200", 10);
  if (!w || w > 600) return; // chỉ cache thumbnail lưới, tránh đầy bộ nhớ Safari với ảnh lightbox

  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      const cc = (res.headers.get("cache-control") || "").toLowerCase();
      if (res.ok && !cc.includes("private")) {
        e.waitUntil(cache.put(e.request, res.clone()).then(() => trim(cache)));
      }
      return res;
    })
  );
});
