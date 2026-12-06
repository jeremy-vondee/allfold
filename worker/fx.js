/* Allfold — the FX proxy.

   Yahoo's chart endpoint is the only source found that updates **intraday** (a
   minute or so behind), and it sends no `access-control-allow-origin`, so a
   browser cannot read it. This Worker can, and answers the shape the app already
   parses: `{ base: 'USD', rates: { GBP: 0.79, ... } }`, one number per currency
   meaning *units of that currency per one US dollar*.

   That is the same contract as `api.exchangerate.fun`, so `logic/rates.ts` only
   changes its URL — the inversion stays where it has always been.

   Deployment is one module, no dependencies: the Worker is uploaded as it stands.
   The pure helpers are exported so `app/tests/fxWorker.test.mjs` can check the
   arithmetic without a network or a Worker runtime. */

const CACHE_SECONDS = 60;
const MAX_SYMBOLS = 60;
const YAHOO = 'https://query1.finance.yahoo.com/v8/finance/chart';
const DEFAULT_SYMBOLS = ['USD', 'EUR', 'GBP', 'JPY', 'NGN'];

/** A three-letter code, or null. Everything else is dropped rather than proxied. */
export function normaliseCode(raw) {
  const code = String(raw ?? '')
    .trim()
    .toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : null;
}

/** The `symbols=` list: valid codes only, de-duplicated, USD first, capped. */
export function symbolList(raw) {
  const asked = String(raw ?? '')
    .split(',')
    .map(normaliseCode)
    .filter((c) => c !== null);
  const list = ['USD', ...asked, ...DEFAULT_SYMBOLS].filter(
    (c, i, all) => all.indexOf(c) === i,
  );
  return list.slice(0, MAX_SYMBOLS);
}

/** Units per USD from a Yahoo price, whichever leg was quoted.
 *
 *  `GBPUSD=X` is quoted as USD per one GBP, so its inverse is what the app wants;
 *  `USDNGN=X` is already quoted as NGN per one USD, so it is used as it stands.
 *  Getting this backwards gives a plausible-looking wrong number, so both legs
 *  are named here rather than inferred at the call site. */
export function unitsPerUsd(price, leg) {
  if (!Number.isFinite(price) || price <= 0) return null;
  return leg === 'inverse' ? 1 / price : price;
}

/** The last traded price out of a Yahoo chart body, or null. */
export function priceFrom(body) {
  const result = body?.chart?.result?.[0];
  if (!result) return null;
  const meta = result.meta ?? {};
  const price = meta.regularMarketPrice;
  if (Number.isFinite(price) && price > 0) return price;
  const closes = result.indicators?.quote?.[0]?.close ?? [];
  for (let i = closes.length - 1; i >= 0; i -= 1) {
    const v = closes[i];
    if (Number.isFinite(v) && v > 0) return v;
  }
  return null;
}

async function getJson(fetchImpl, url) {
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Allfold FX proxy)' },
    cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true },
  });
  if (!res.ok) return null;
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/** One currency, in units per USD. `{X}USD=X` first; the other leg second,
    because Yahoo lists some currencies only one way round (NGN, for one). */
export async function rateFor(fetchImpl, code) {
  if (code === 'USD') return 1;
  const direct = await getJson(fetchImpl, `${YAHOO}/${code}USD%3DX?interval=1m&range=1d`);
  const directPrice = priceFrom(direct);
  if (directPrice !== null) return unitsPerUsd(directPrice, 'inverse');
  const inverse = await getJson(fetchImpl, `${YAHOO}/USD${code}%3DX?interval=1m&range=1d`);
  return unitsPerUsd(priceFrom(inverse), 'direct');
}

/** The whole table, in parallel. A currency with no quote is left out rather
    than guessed: a missing rate makes the app say "no rate", which is true. */
export async function ratesFor(fetchImpl, codes) {
  const pairs = await Promise.all(codes.map(async (code) => [code, await rateFor(fetchImpl, code)]));
  const rates = {};
  for (const [code, rate] of pairs) if (rate !== null) rates[code] = rate;
  return rates;
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'cache-control': `public, max-age=${CACHE_SECONDS}`,
};

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (request.method !== 'GET') {
      return new Response('Method not allowed', { status: 405, headers: CORS });
    }
    const url = new URL(request.url);
    const codes = symbolList(url.searchParams.get('symbols'));
    const cache = caches.default;
    const key = new Request(`https://fx.allfold/cache?symbols=${codes.join(',')}`);
    const hit = await cache.match(key);
    if (hit) return hit;

    const rates = await ratesFor(fetch, codes);
    const body = JSON.stringify({
      base: 'USD',
      rates,
      asOf: new Date().toISOString(),
      source: 'yahoo',
    });
    const res = new Response(body, {
      headers: { ...CORS, 'content-type': 'application/json; charset=utf-8' },
    });
    if (Object.keys(rates).length > 1) {
      await cache.put(key, new Response(body, { headers: res.headers }));
    }
    return res;
  },
};
