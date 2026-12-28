// Offline copy. Change VERSION whenever any file changes. A new version is downloaded completely, then waits
// until the app has been closed or she taps Update now, so files are never swapped while she is using it.
const VERSION = "17";
const CACHE = `day-log-${VERSION}`;
const FILES = ["./", "app.js", "logic.js", "store.js", "report.js", "photo.js", "help.js", "styles.css", "manifest.webmanifest", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" }))))));
self.addEventListener("message", e => { if (e.data === "update") self.skipWaiting(); });
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("day-log-") && k !== CACHE).map(k => caches.delete(k))))));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  const page = e.request.mode === "navigate";
  e.respondWith(caches.open(CACHE).then(c => c.match(page ? "./" : e.request, { ignoreSearch: true })).then(hit => hit || fetch(e.request)));
});
