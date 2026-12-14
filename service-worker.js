// Network first, cache as a fallback: players always get the newest
// version when online, and the game still opens offline.
const CACHE = 'purrfect-pile-v7';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './game.js',
  './assets/js/cats.js',
  './assets/js/audio.js',
  './assets/js/sounds.js',
  './assets/js/vendor/plinkfx-core.js',
  './assets/js/vendor/planck.min.js',
  './manifest.webmanifest',
  './assets/fonts/baloo2.woff2',
  './assets/fonts/nunito.woff2',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon.png',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request)
      .then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request, { ignoreSearch: true }).then(cached => cached || caches.match('./index.html'))),
  );
});
