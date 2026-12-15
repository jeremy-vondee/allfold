/* The worker itself, run in Node with a stubbed cache and network.

   It is the one piece that only ever runs on Cloudflare, so nothing else in the
   suite would catch a broken route: a typo in `/logo` would show up as a missing
   image on a phone and nowhere else. The stubs are small on purpose — a fake
   cache that records what was put, and a fake fetch that answers the two
   upstreams by host. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

/** The Cache API the worker expects, recording what it stores. */
const stored = new Map();
globalThis.caches = {
  default: {
    match: async (req) => stored.get(String(req.url))?.clone(),
    put: async (req, res) => {
      stored.set(String(req.url), res.clone());
    },
  },
};

const { default: worker } = await import('../workers/yahoo-quotes/src/worker.js');

const ctx = { waitUntil: (p) => p };

/** A response for each upstream the worker talks to. */
function stubs({ yahooStatus = 200, logoStatus = 200 } = {}) {
  const calls = [];
  globalThis.fetch = async (url) => {
    const href = String(url);
    calls.push(href);
    if (href.startsWith('https://query1.finance.yahoo.com')) {
      return new Response(JSON.stringify({ chart: { result: [{ meta: { symbol: 'AAPL' } }], error: null } }), {
        status: yahooStatus,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (href.startsWith('https://financialmodelingprep.com')) {
      return new Response(new Uint8Array([137, 80, 78, 71]), {
        status: logoStatus,
        headers: { 'content-type': 'image/png' },
      });
    }
    return new Response('unexpected host', { status: 500 });
  };
  return calls;
}

const call = (path, init) => worker.fetch(new Request(`https://w.example${path}`, init), {}, ctx);

test('health answers, so a deploy can be checked before the app is pointed at it', async () => {
  stubs();
  const res = await call('/health');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, service: 'allfold-yahoo-quotes' });
});

test('the preflight a browser sends before the first fetch is allowed', async () => {
  stubs();
  const res = await call('/?symbols=AAPL', { method: 'OPTIONS' });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
});

test('the bare address answers like health, because that is how a deploy is checked', async () => {
  stubs();
  const res = await call('/');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.match(body.usage.prices, /symbols=/);
});

test('a malformed request is still refused', async () => {
  stubs();
  assert.equal((await call('/?symbols=../../etc/passwd')).status, 400);
  // More than the ceiling is a mistyped query, not a portfolio.
  const many = Array.from({ length: 41 }, (_, i) => `S${i}`).join(',');
  assert.equal((await call(`/?symbols=${many}`)).status, 400);
});

test('a batch is fetched once and then served from the cache', async () => {
  stored.clear();
  const calls = stubs();
  const first = await call('/?symbols=AAPL,BP.L');
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('x-cache'), 'miss');
  const body = await first.json();
  assert.deepEqual(Object.keys(body.results).sort(), ['AAPL', 'BP.L']);
  const upstream = calls.filter((c) => c.includes('finance.yahoo.com')).length;

  const second = await call('/?symbols=BP.L,AAPL');
  assert.equal(second.status, 200);
  assert.equal(second.headers.get('x-cache'), 'hit');
  // The same portfolio in another order costs nothing.
  assert.equal(calls.filter((c) => c.includes('finance.yahoo.com')).length, upstream);
});

test('a symbol the upstream refuses is reported, not fatal', async () => {
  stored.clear();
  stubs({ yahooStatus: 404 });
  const res = await call('/?symbols=NOPE');
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(body.results), []);
  assert.match(body.errors.NOPE, /HTTP 404/);
});

test('a logo is served as an image, and a missing one as a 404 the app can fall back from', async () => {
  stored.clear();
  const calls = stubs();
  const res = await call('/logo?symbol=BP.L');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/png');
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.match(calls.join(' '), /financialmodelingprep\.com\/image-stock\/BP\.L\.png/);

  stubs({ logoStatus: 404 });
  const missing = await call('/logo?symbol=ZZZZ');
  assert.equal(missing.status, 404);
  // Still CORS: a browser must be able to read the failure, not just the image.
  assert.equal(missing.headers.get('access-control-allow-origin'), '*');

  assert.equal((await call('/logo?symbol=<script>')).status, 400);
});

/** The routes the app now depends on for more than prices. Each answers with a
    `service` marker, because a worker deployed before the path existed answers
    it with *prices* — and a caller that trusted the status code would read a
    day of quotes as a year of closes or as a dividend history. */

test('history asks for the interval and range, and is marked as history', async () => {
  stored.clear();
  const calls = stubs();
  const res = await call('/history?symbols=AAPL&interval=1wk&range=max');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.service, 'allfold-yahoo-history');
  assert.ok(body.results.AAPL);
  assert.match(calls.join(' '), /interval=1wk&range=max/);
  // Yahoo's own limits are enforced here rather than passed through as a 400.
  assert.equal((await call('/history?symbols=AAPL&interval=2s')).status, 400);
  assert.equal((await call('/history?symbols=AAPL&range=99y')).status, 400);
});

test('dividends asks Yahoo for the dividend events, and is marked as dividends', async () => {
  stored.clear();
  const calls = stubs();
  const res = await call('/dividends?symbols=AAPL,BP.L');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.service, 'allfold-yahoo-dividends');
  assert.deepEqual(Object.keys(body.results).sort(), ['AAPL', 'BP.L']);
  assert.match(calls.join(' '), /events=div/);
  assert.equal((await call('/dividends')).status, 400);
});

test('search hands back Yahoo’s own body, and refuses an empty query', async () => {
  stored.clear();
  stubs();
  const res = await call('/search?q=vodafone');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.service, 'allfold-yahoo-search');
  assert.ok(body.body);
  assert.equal((await call('/search?q=%20')).status, 400);
});

test('wrangler.toml points at the worker this file runs', () => {
  // The repo has two files called index.js and people paste the wrong one — the
  // app's Expo entry, which imports react and expo and cannot run on Cloudflare.
  // The worker entry is therefore named worker.js, and this pins the rename.
  const toml = readFileSync(new URL('../workers/yahoo-quotes/wrangler.toml', import.meta.url), 'utf8');
  const main = /^main\s*=\s*"([^"]+)"/m.exec(toml)?.[1];
  assert.equal(main, 'src/worker.js');
  assert.ok(existsSync(new URL(`../workers/yahoo-quotes/${main}`, import.meta.url)));
  assert.equal(typeof worker.fetch, 'function');
});
