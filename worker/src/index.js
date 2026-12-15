/* Allfold — FX proxy Worker.

   The network half. Everything worth reasoning about lives in merge.js, which
   is pure and tested; this file only fetches, batches, caches and sets CORS.

   Why a proxy at all: Yahoo's FX figures are genuinely intraday (a tick every
   minute or so) but it sends no CORS header, so the browser cannot read them.
   Nothing else free is both intraday and CORS-enabled, and public CORS proxies
   were tried and proved undependable (403/502/timeouts). A Worker we control is
   the smallest thing that closes the gap, and it runs on the free tier.

   The response is shaped like `api.exchangerate.fun`, so the app's
   `parseRatesResponse` consumes it unchanged.

   Routes:
     GET /latest?base=USD   the merged rate table (the only route the app needs)
     GET /health            a liveness check, no upstream call
     GET / /privacy /terms  the public pages (pages.js) — the OAuth consent
                            screen needs a home page and a privacy policy
     OPTIONS *              CORS preflight

   Deploy: `npx wrangler deploy` from this directory (see wrangler.toml). The
   app then points RATES_ENDPOINT at the deployed URL. */

import {
  REFERENCE_ENDPOINT, USER_AGENT, YAHOO_BATCH, YAHOO_SPARK,
  chunk, mapLimit, mergeIntraday, parseReferenceFeed, parseSparkBatch,
} from './merge.js';
import { handleSync } from './vault.js';
import { pageFor } from './pages.js';
import { getPostHog } from './posthog.js';
import { getLogger } from './logs.js';

/** Error-tracking events are not tied to a user (the proxy has none for the
    public routes), so they carry a stable service id as the distinct id. */
const ERROR_DISTINCT_ID = 'allfold-fx-proxy';

/** Errors already reported with a user's id, so the global boundary does not
    report them a second time. */
const reported = new WeakSet();

/** Every currency the app offers. The reference feed is asked for exactly this
    set, so the proxy never returns a currency the picker cannot show. Kept in
    step with app/src/data/currencyMeta.ts (166 codes); regenerating that file
    should regenerate this list too.

    GBP is swept like any other currency, and that matters more than it looks:
    the app builds every cross-rate as `rates.GBP / rates[X]`, so the GBP leg is
    the pivot the whole table is expressed through. Leaving it at the hourly
    value would keep every converted figure pinned to a leg up to an hour old
    even though the rates either side of it were a minute old. Yahoo's
    `USDGBP=X` is quoted the same way round as the feed's `GBP` leg (both are
    units of GBP per 1 USD), so overwriting it is a like-for-like swap. The app
    still pins GBP itself to exactly 1; only the pivot leg moves. */
const CURRENCIES = [
  'AED','AFN','ALL','AMD','ANG','AOA','ARS','AUD','AWG','AZN','BAM','BBD','BDT','BGN','BHD','BIF','BMD','BND','BOB','BRL',
  'BSD','BTN','BWP','BYN','BZD','CAD','CDF','CHF','CLF','CLP','CNH','CNY','COP','CRC','CUP','CVE','CZK','DJF','DKK','DOP',
  'DZD','EGP','ERN','ETB','EUR','FJD','FKP','FOK','GBP','GEL','GGP','GHS','GIP','GMD','GNF','GTQ','GYD','HKD','HNL','HRK',
  'HTG','HUF','IDR','ILS','IMP','INR','IQD','IRR','ISK','JEP','JMD','JOD','JPY','KES','KGS','KHR','KID','KMF','KRW','KWD',
  'KYD','KZT','LAK','LBP','LKR','LRD','LSL','LYD','MAD','MDL','MGA','MKD','MMK','MNT','MOP','MRU','MUR','MVR','MWK','MXN',
  'MYR','MZN','NAD','NGN','NIO','NOK','NPR','NZD','OMR','PAB','PEN','PGK','PHP','PKR','PLN','PYG','QAR','RON','RSD','RUB',
  'RWF','SAR','SBD','SCR','SDG','SEK','SGD','SHP','SLE','SLL','SOS','SRD','SSP','STN','SYP','SZL','THB','TJS','TMT','TND',
  'TOP','TRY','TTD','TVD','TWD','TZS','UAH','UGX','USD','UYU','UZS','VES','VND','VUV','WST','XAF','XCD','XCG','XDR','XOF',
  'XPF','YER','ZAR','ZMW','ZWG','ZWL',
];

/** The currency every rate is quoted against. The app's parser rejects anything
    else, so the proxy is fixed to USD rather than pretending to be general. */
const BASE = 'USD';

/** How long a merged table is served from cache before it is rebuilt.

    The freshest upstream tick is ~1 minute old, so a 60-second cache keeps the
    figure honest while collapsing every viewer onto one upstream fetch per
    minute — the free tier is 100k requests/day, and a household of devices
    polling every five minutes must not each spend a request. */
const CACHE_SECONDS = 60;

/** Concurrency for the Yahoo batches. Nine sequential round trips is slow;
    nine at once earns a 429. Four is the compromise. */
const YAHOO_CONCURRENCY = 4;

/** An upstream fetch that never returns would hang the request until the
    Worker's own limit. Failing at 8s lets the reference feed's answer stand. */
const UPSTREAM_TIMEOUT_MS = 8000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      // A proxy answer is only worth caching for as long as its freshness claim,
      // so the browser is told the same 60s the edge uses. An error is never
      // cached: a 404 or 405 held at the edge outlived the deploy that added the
      // route, and answered "Not found. Try /latest" for a route that existed.
      'Cache-Control': status >= 400 ? 'no-store' : `public, max-age=${CACHE_SECONDS}`,
      ...CORS,
      ...extraHeaders,
    },
  });
}

/** A fetch with a timeout, so one slow upstream cannot hold the whole response.
    Aborts rather than waits; the caller treats it as that source being absent. */
async function fetchWithTimeout(url, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** The hourly reference feed. Always fetched: it is the floor, and it is the
    only source for the 23 currencies Yahoo has no pair for. */
async function fetchReference() {
  const res = await fetchWithTimeout(`${REFERENCE_ENDPOINT}`, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`reference feed HTTP ${res.status}`);
  return parseReferenceFeed(await res.json());
}

/** The intraday figures, in `YAHOO_BATCH`-sized calls run a few at a time.

    A batch that fails is skipped rather than failing the whole request: the
    reference value for those currencies still stands, so a partial Yahoo outage
    degrades to hourly rates instead of to no rates at all. */
async function fetchIntraday(codes) {
  const batches = chunk(codes, YAHOO_BATCH);
  const results = await mapLimit(batches, YAHOO_CONCURRENCY, async (batch) => {
    const symbols = batch.map((c) => `USD${c}=X`).join(',');
    const url = `${YAHOO_SPARK}?symbols=${encodeURIComponent(symbols)}&range=1d&interval=1m`;
    try {
      const res = await fetchWithTimeout(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      });
      if (!res.ok) return {};
      return parseSparkBatch(await res.json(), batch);
    } catch {
      return {};
    }
  });
  return Object.assign({}, ...results);
}

async function buildRates() {
  const reference = await fetchReference();
  // Only ask Yahoo about currencies the feed already carries, so the key set is
  // the feed's own and no currency appears that the app cannot price. GBP is
  // included: it is the pivot leg every cross-rate divides by, so it wants to be
  // as fresh as the rates either side of it.
  const sweep = CURRENCIES.filter((c) => c !== BASE && c in reference.rates);
  let intraday = {};
  try {
    intraday = await fetchIntraday(sweep);
  } catch {
    // Yahoo is entirely optional: the reference answer is complete without it.
    intraday = {};
  }
  return mergeIntraday(reference, intraday);
}

const worker = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    // Sync is its own surface — it takes PUT and POST, and it carries a user's
    // ciphertext — so it is answered before the read-only FX routes and never
    // falls through into them.
    // Identity belongs to the request: the sync routes learn the caller's
    // Google `sub` (a stable id, never the email) inside handleSync, which
    // reports it here so an error thrown afterwards is attributed to that user.
    // The edge SDK has no context storage, so the id is passed explicitly.
    let syncUserId;
    try {
      const sync = await handleSync(request, env, url, fetch, (sub) => {
        syncUserId = sub;
      }, (event, properties) => {
        // Only called once the caller is identified, so syncUserId is the Google `sub`.
        getPostHog(env, ctx)?.capture({ distinctId: syncUserId, event, properties });
        if (event === 'sync_push_conflicted') {
          getLogger(env, ctx).warn('sync push rejected: stale base revision', properties);
        }
      });
      if (sync) return sync;
    } catch (err) {
      try {
        getPostHog(env, ctx)?.captureException(err, { distinctId: syncUserId });
        if (err && typeof err === 'object') reported.add(err);
      } catch {
        // Reporting must never mask the original error.
      }
      throw err;
    }

    if (request.method !== 'GET') {
      return json({ error: 'Method not allowed' }, 405);
    }
    if (url.pathname === '/health') {
      return json({ ok: true, service: 'allfold-fx-proxy' });
    }
    const page = pageFor(url.pathname);
    if (page) {
      return new Response(page, {
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
      });
    }
    if (url.pathname !== '/latest') {
      return json({ error: 'Not found. Try /latest' }, 404);
    }

    // The base is fixed to USD; an app asking for another gets the one it needs
    // to be told rather than a silently different table.
    const asked = url.searchParams.get('base');
    if (asked && asked.toUpperCase() !== BASE) {
      return json({ error: `Only base=${BASE} is served` }, 400);
    }

    // Cache Storage is shared across every viewer and survives between requests,
    // so N devices polling cost one upstream rebuild per minute, not N.
    const cache = caches.default;
    const cacheKey = new Request(`${url.origin}/latest?base=${BASE}`, { method: 'GET' });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;

    try {
      const startedAt = Date.now();
      const body = await buildRates();
      getLogger(env, ctx).info('fx rate table rebuilt', {
        source: body.source,
        intraday_currencies: body.intraday,
        duration_ms: Date.now() - startedAt,
      });
      const response = json(body);
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
      return response;
    } catch (err) {
      // The one thing that must never happen is a 200 with a half-read table:
      // the app would treat it as a real rate and convert on it. A failure is a
      // 502, which the app already handles by keeping its cached rate and
      // labelling it stale.
      try {
        getLogger(env, ctx).error('fx rate rebuild failed: rate sources unavailable', {
          reason: String(err && err.message || err),
        });
        getPostHog(env, ctx)?.captureException(err, { distinctId: ERROR_DISTINCT_ID });
      } catch {
        // Reporting must never change the 502 the app already handles.
      }
      return json({ error: 'rate sources unavailable', detail: String(err && err.message || err) }, 502);
    }
  },
};

/** The Worker's global error boundary: anything a route throws that the routes
    do not handle themselves is reported to PostHog, then rethrown so the
    runtime's own behaviour (a 500, the log line) is unchanged. */
export default {
  async fetch(request, env, ctx) {
    try {
      return await worker.fetch(request, env, ctx);
    } catch (err) {
      try {
        if (!reported.has(err)) {
          getPostHog(env, ctx)?.captureException(err, { distinctId: ERROR_DISTINCT_ID });
        }
      } catch {
        // Reporting must never mask the original error.
      }
      throw err;
    }
  },
};
