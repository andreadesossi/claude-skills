const APP = "planner-demo42", RELEASE = 1; // raise RELEASE on EVERY change to any file, or phones keep the old app
const CACHE = `${APP}-r${RELEASE}`;
const FILES = ["./", "index.html", "app.js", "data-core.js", "data-config.js", "manifest.webmanifest"];
self.addEventListener("install", e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))));
});
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k === "planner-v1" || k.startsWith(`${APP}-`) && k !== CACHE) await caches.delete(k); // never touch other apps' caches
  await self.clients.claim();
})()));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r ?? fetch(e.request)));
});
