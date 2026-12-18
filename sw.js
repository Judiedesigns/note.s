// Offline app shell for Random Notes.
// Network-first keeps normal browsing fresh; the cache is the fallback when
// the network is slow or unavailable.

const CACHE_NAME = "random-notes-shell-v47";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./favicon.svg",
  "./bg-2.jpg",
  "./assets/icons/planner.png",
  "./assets/icons/notes.png",
  "./assets/icons/readme.png",
  "./assets/wallpapers/sky-classic-thumb.webp",
  "./assets/wallpapers/clouds-wide.avif",
  "./assets/wallpapers/clouds-thumb.webp",
  "./assets/wallpapers/alpine-wide.avif",
  "./assets/wallpapers/alpine-thumb.webp",
  "./assets/wallpapers/forest-wide.avif",
  "./assets/wallpapers/forest-thumb.webp",
  "./assets/wallpapers/coast-wide.avif",
  "./assets/wallpapers/coast-thumb.webp",
  "./assets/wallpapers/night-wide.avif",
  "./assets/wallpapers/night-thumb.webp",
  "./assets/wallpapers/desert-wide.avif",
  "./assets/wallpapers/desert-thumb.webp",
  "./assets/wallpapers/sky-portrait.avif",
  "./assets/wallpapers/clouds-portrait.avif",
  "./assets/wallpapers/alpine-portrait.avif",
  "./assets/wallpapers/forest-portrait.avif",
  "./assets/wallpapers/coast-portrait.avif",
  "./assets/wallpapers/night-portrait.avif",
  "./assets/wallpapers/desert-portrait.avif"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      })
      .catch(async () => {
        // Query strings (e.g. styles.css?v=...) are cache busters, not
        // different files, so fall back to the same path if the exact
        // versioned URL was never cached.
        const cached = await caches.match(request, { ignoreSearch: true });
        if (cached) return cached;
        if (request.mode === "navigate") {
          const shell = await caches.match("./index.html");
          if (shell) return shell;
        }
        return Response.error();
      })
  );
});
