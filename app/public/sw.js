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

/* The rates the app and this worker share, and the tag the page registers.

   Kept in step with `logic/rates.ts` by a test (`sw.test.mjs`), because the two
   live in different worlds — the worker is plain JS with no imports, the app is
   TypeScript — and a silent drift would mean a background refresh the page never
   reads. */
const RATES_CACHE = 'allfold-rates';
const RATES_CACHE_URL = '/__rates__';
const RATES_SYNC_TAG = 'rates-refresh';
const RATES_ENDPOINT = 'https://allfold-fx-proxy.solomonodonkor79.workers.dev/latest?base=USD';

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

/* Refresh the rate feed while the app is closed.

   A periodic background sync wakes the worker on the browser's own schedule, so
   the rate is current the next time the app is opened — which a foreground timer
   cannot do, because the timer only runs while a tab is open. This is best-effort
   by design: the browser decides whether and when to fire it (it weighs the
   install's engagement and the battery), so the app must never assume a fresh
   rate is waiting.

   The worker deliberately does no parsing. It fetches the feed and stores the raw
   body; the app normalises it through `parseRatesResponse` when it reads the
   cache. That keeps the rate inversion — the riskiest logic in the app — in one
   place, instead of duplicating it here in plain JS where it would silently
   drift. */
self.addEventListener('periodicsync', (event) => {
  if (event.tag !== RATES_SYNC_TAG) return;
  event.waitUntil(refreshRates());
});

async function refreshRates() {
  try {
    const response = await fetch(RATES_ENDPOINT, { cache: 'no-store' });
    if (!response.ok) return;
    // Read the body once, then keep a copy: a Response body can only be consumed
    // a single time.
    const body = await response.text();
    await (await caches.open(RATES_CACHE)).put(
      RATES_CACHE_URL,
      new Response(body, { headers: { 'content-type': 'application/json' } }),
    );
  } catch {
    // Offline, or the feed is down. The last good rate is still in the cache, and
    // the app labels it by age, so there is nothing to recover from here.
  }
}
