/* Allfold — service worker.

   The last piece that makes the app installable and usable offline. The manifest
   and the icons say "install me"; this says "and I will still open when the
   network is gone".

   The strategy is network-first, deliberately. This is a finance app: a stale
   bundle that shows yesterday's balance is worse than a slow one, so when the
   network answers we always take the fresh response and refresh the cache with
   it. Only when the fetch fails — offline, or a flaky connection — do we fall
   back to the last good copy, and for a navigation to an unknown path we fall
   back to the shell so the SPA still boots. */

const CACHE = 'allfold-v1';
const SHELL = ['/', '/index.html', '/manifest.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        return response;
      })
      .catch(() =>
        caches
          .match(request)
          .then((hit) => hit || (request.mode === 'navigate' ? caches.match('/index.html') : undefined)),
      ),
  );
});
