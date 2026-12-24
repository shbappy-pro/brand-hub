// Offline shell for the app. GitHub API calls are never cached.
const CACHE = "brand-hub-v12";
const SHELL = ["./", "index.html", "style.css", "i18n.js", "chart.umd.js", "js-yaml.min.js", "manifest.webmanifest", "fonts/Poppins-Bold.ttf",
  "js/core.js", "js/home.js", "js/brand.js", "js/ai.js", "js/meta.js", "js/sync.js", "js/me.js", "js/demo.js", "js/portfolio.js", "js/main.js",
  "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // API & images: network only
  // network first, fall back to cache when offline
  e.respondWith(fetch(e.request).then((res) => {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request)));
});
