const APP = "planner-demo-t4c8", RELEASE = 1; // raise RELEASE on EVERY change to any file, or phones keep the old app
const CACHE = `${APP}-r${RELEASE}`;
const FILES = ["./", "index.html", "style.css", "app.js", "data-core.js", "data-config.js", "manifest.webmanifest", "title-font.woff2", "icon-180.png", "icon-192.png", "icon-512.png"];
self.addEventListener("install", e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))));
});
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(`${APP}-`) && k !== CACHE) await caches.delete(k); // never touch other apps' caches
  await self.clients.claim();
})()));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r ?? fetch(e.request)));
});
