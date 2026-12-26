/*
 * Fog of War service worker.
 *
 * The app serves the game shell at /game/:roomId (the file on disk is
 * /game.html), so navigations are network-first with an offline fallback
 * to the precached shell instead of a cache-first match on the room URL.
 * API and socket traffic is never cached.
 */
const CACHE_NAME = "fog-of-war-v14";

// Only URLs that exist as static files under public/ (plus "/" itself).
const PRECACHE_URLS = [
  "/",
  "/index.html",
  "/game.html",
  "/game.css",
  "/game.js",
  "/shared.css",
  "/option-a.css",
  "/ads.js",
  "/account.js",
  "/page.css",
  "/manifest.json",
  "/analytics.js",
  "/favicon.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // Add one by one so a single missing asset cannot fail the whole
      // install and leave the previous worker in charge forever.
      Promise.all(
        PRECACHE_URLS.map((url) =>
          cache.add(url).catch(() => {
            /* shell asset unavailable; navigation fallback still applies */
          }),
        ),
      ),
    ),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

function isNeverCache(pathname) {
  return pathname.startsWith("/api/") || pathname.startsWith("/socket.io/");
}

function handleNavigation(event, url) {
  const isGame = url.pathname === "/game" || url.pathname.startsWith("/game/");
  const shellUrl = isGame ? "/game.html" : "/";
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok && (isGame || url.pathname === "/")) {
          // Refresh the precached shell with the copy the server just sent.
          const copy = response.clone();
          event.waitUntil(
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put(shellUrl, copy))
              .catch(() => {}),
          );
        }
        return response;
      })
      .catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        return (
          (await cache.match(shellUrl)) ||
          (await cache.match("/")) ||
          (await cache.match("/index.html")) ||
          Response.error()
        );
      }),
  );
}

function handleStatic(event) {
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(event.request);
      const network = fetch(event.request)
        .then((response) => {
          const cacheControl = response.headers.get("Cache-Control") || "";
          if (
            response.status === 200 &&
            !cacheControl.includes("no-store")
          ) {
            event.waitUntil(
              cache.put(event.request, response.clone()).catch(() => {}),
            );
          }
          return response;
        })
        .catch(() => cached);
      // Stale-while-revalidate: instant shell, fresh copy next load.
      return cached || network;
    }),
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isNeverCache(url.pathname)) return;
  if (request.headers.has("range")) return;

  if (request.mode === "navigate") {
    handleNavigation(event, url);
  } else {
    handleStatic(event);
  }
});
