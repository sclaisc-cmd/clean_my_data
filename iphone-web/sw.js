/* Minimal offline service worker (Phase 2).
 * - Core app shell is precached on install so opening offline is instant.
 * - Heavy optional assets (./vendor/*, ./assets/*) are cached on first use (stale-while-revalidate).
 * - No user data is ever cached: all processing happens in memory in the page.
 */
const CACHE = "cmd-iphone-v22";
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon.svg",
  "./apple-touch-icon.png",
  "./icon-192.png",
  "./icon-512.png",
  "./src/style.css",
  "./src/main.js",
  "./src/i18n.js",
  "./src/audit.js",
  "./src/categories.js",
  "./src/validators.js",
  "./src/keyword_rules.js",
  "./src/zip.js",
  "./src/detector.js",
  "./src/pixels.js",
  "./src/image_editor.js",
  "./src/visual_math.js",
  "./src/visual.js",
  "./src/pdf_editor.js",
  "./src/batch_editor.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req, { cache: "no-cache" })
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put("./index.html", copy));
          }
          return res;
        })
        .catch(() => caches.match("./index.html").then((r) => r || caches.match("./"))),
    );
    return;
  }

  // App code & styles: network-first so HTML and JS/CSS never mismatch after a deploy.
  if (url.pathname.includes("/src/")) {
    event.respondWith(
      fetch(req, { cache: "no-cache" })
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req)),
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
