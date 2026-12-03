/* Allfold — the Yahoo Finance proxy.

   Yahoo sends no `access-control-allow-origin` header, so a browser cannot read
   its answer, and the app has no server. This Worker is that server: it is the
   smallest one that works. It fetches Yahoo's chart JSON for each symbol asked
   for, hands the bodies back untouched, and adds the one header the browser
   needs.

   It PARSES NOTHING. The app has one parser (`app/src/logic/yahooQuotes.ts`,
   tested against captured payloads), and a second one here would be a second
   thing to keep right — including the rule that London quotes in pence. This
   worker does not know what a price is.

   Free tier: 100,000 requests a day, no per-second limit. A portfolio of thirteen
   holdings costs one request per refresh, and the answer is cached for a minute,
   so a screen opened and closed repeatedly spends nothing.

   Deploy with `npx wrangler deploy`; see README.md. */

const YAHOO = 'https://query1.finance.yahoo.com/v8/finance/chart';
/** Company logos. Free, no key, and it answers `BP.L` and `SAP.DE` as well as a
    bare Nasdaq ticker — the same suffix the prices use. It is fetched from here
    rather than by the phone so the only host the app talks to is this worker. */
const LOGO = 'https://financialmodelingprep.com/image-stock';
/** A logo does not change; a week of caching is a courtesy to the source, not a
    freshness claim. */
const LOGO_CACHE_SECONDS = 7 * 24 * 60 * 60;
/** Yahoo refuses a request with no user agent, and rate-limits one that looks
    like a scraper. This is honest about what it is. */
const USER_AGENT = 'Mozilla/5.0 (compatible; AllfoldQuotes/1.0; +https://allfold.app)';
/** How long one batch is reused. **This is the ceiling on how fresh a price can
    look**, because the app's poll cannot see past it: the key ignores every
    query parameter, so a one-second poll against a sixty-second cache returned
    the same body sixty times and the screen looked frozen.

    Ten seconds is the compromise the fan-out allows. This worker fetches Yahoo
    **once per symbol** (Yahoo's chart endpoint is per-symbol), so a miss on a
    sixteen-holding portfolio is sixteen upstream requests: ten seconds is six
    misses a minute, ninety-six requests, and that is already close to what Yahoo
    will take from one edge. A one-second cache would be 960 a minute and would
    be answered with 429s — which is why the app's own poll is the cheap part and
    this number is the expensive one. */
const CACHE_SECONDS = 10;
/** The most symbols one request may ask for. A portfolio is a handful; this is
    the ceiling that stops a mistyped query fanning out to thousands. */
const MAX_SYMBOLS = 40;
const TIMEOUT_MS = 8000;

const ALLOWED = /^[A-Z0-9.^=-]{1,20}$/;

function corsHeaders(env) {
  return {
    'access-control-allow-origin': env.ALLOW_ORIGIN || '*',
    'access-control-allow-methods': 'GET, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '86400',
  };
}

function json(body, env, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(env), 'content-type': 'application/json; charset=utf-8' },
  });
}

/** One symbol, one attempt, with a timeout. */
async function once(symbol) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const url = `${YAHOO}/${encodeURIComponent(symbol)}?interval=1d&range=1d`;
    return await fetch(url, {
      headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
      signal: controller.signal,
      // The Worker's own cache is the Cache API below; this keeps Yahoo's CDN
      // out of the way of the freshness the app expects.
      cf: { cacheTtl: 0 },
    });
  } finally {
    clearTimeout(timer);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Fetch one symbol's chart body, retrying once on a rate limit or a server
    error. Returns `{ ok: true, body }` or `{ ok: false, error }`; it never
    throws, because one bad ticker must not lose the other twelve. */
async function fetchSymbol(symbol) {
  let lastStatus = 0;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await once(symbol);
      lastStatus = res.status;
      if (res.ok) return { ok: true, body: await res.json() };
      // 429 and 5xx are worth one more try; 404 is Yahoo's "no such symbol" and
      // will say so in the body, which the app turns into a refusal.
      if (res.status !== 429 && res.status < 500) {
        const text = await res.text();
        return { ok: false, error: `HTTP ${res.status}${text ? `: ${text.slice(0, 120)}` : ''}` };
      }
    } catch (e) {
      lastStatus = 0;
      if (attempt === 1) return { ok: false, error: String(e && e.message ? e.message : e) };
    }
    if (attempt === 0) await sleep(400);
  }
  return { ok: false, error: `HTTP ${lastStatus || 'error'}` };
}

/** One instrument's logo, or a 404 the app turns back into a monogram.

    It never fails loudly: a logo is decoration, not a price. */
async function logo(url, env, ctx) {
  const symbol = (url.searchParams.get('symbol') || '').trim().toUpperCase();
  if (!ALLOWED.test(symbol)) return json({ error: 'a valid symbol is required' }, env, 400);

  const key = new Request(`${url.origin}/logo?symbol=${encodeURIComponent(symbol)}`, { method: 'GET' });
  const cache = caches.default;
  const hit = await cache.match(key);
  if (hit) return hit;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let upstream;
  try {
    upstream = await fetch(`${LOGO}/${encodeURIComponent(symbol)}.png`, {
      headers: { 'user-agent': USER_AGENT },
      signal: controller.signal,
      cf: { cacheTtl: LOGO_CACHE_SECONDS },
    });
  } catch {
    return new Response(null, { status: 404, headers: corsHeaders(env) });
  } finally {
    clearTimeout(timer);
  }
  if (!upstream.ok) return new Response(null, { status: 404, headers: corsHeaders(env) });

  const headers = {
    ...corsHeaders(env),
    'content-type': upstream.headers.get('content-type') || 'image/png',
    'cache-control': `public, max-age=${LOGO_CACHE_SECONDS}`,
  };
  const bytes = await upstream.arrayBuffer();
  ctx.waitUntil(cache.put(key, new Response(bytes, { headers })));
  return new Response(bytes, { headers });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(env) });
    }
    if (request.method !== 'GET') return json({ error: 'GET only' }, env, 405);
    if (url.pathname === '/health') return json({ ok: true, service: 'allfold-yahoo-quotes' }, env);
    if (url.pathname === '/logo') return logo(url, env, ctx);

    const asked = (url.searchParams.get('symbols') || '')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    if (asked.length === 0) {
      // Opening the worker's own address in a browser is how a deploy is
      // checked, and an error there reads as a broken deploy. The root answers
      // like `/health` and says how to call it; only a request that *asked* for
      // something malformed is a 400.
      return json(
        {
          ok: true,
          service: 'allfold-yahoo-quotes',
          usage: {
            prices: '?symbols=AAPL,VOD.L,SAP.DE',
            logo: '/logo?symbol=AAPL',
            health: '/health',
          },
          note: "Allfold's price feed — nothing to configure here.",
        },
        env,
      );
    }
    if (asked.length > MAX_SYMBOLS) {
      return json({ error: `at most ${MAX_SYMBOLS} symbols per request` }, env, 400);
    }
    const bad = asked.filter((s) => !ALLOWED.test(s));
    if (bad.length > 0) return json({ error: `bad symbol: ${bad[0]}` }, env, 400);

    const symbols = [...new Set(asked)];
    // The cache key is order-independent, so the same portfolio in a different
    // order is the same answer.
    const key = new Request(`${url.origin}/?symbols=${[...symbols].sort().join(',')}`, { method: 'GET' });
    const cache = caches.default;
    const hit = await cache.match(key);
    if (hit) {
      const body = await hit.text();
      return new Response(body, {
        headers: {
          ...corsHeaders(env),
          'content-type': 'application/json; charset=utf-8',
          'x-cache': 'hit',
        },
      });
    }

    const results = {};
    const errors = {};
    const settled = await Promise.all(
      symbols.map(async (symbol) => ({ symbol, ...(await fetchSymbol(symbol)) })),
    );
    for (const r of settled) {
      if (r.ok) results[r.symbol] = r.body;
      else errors[r.symbol] = r.error;
    }

    const payload = JSON.stringify({ results, errors, fetchedAt: Date.now() });
    ctx.waitUntil(
      cache.put(
        key,
        new Response(payload, {
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': `public, max-age=${CACHE_SECONDS}`,
          },
        }),
      ),
    );

    return new Response(payload, {
      headers: {
        ...corsHeaders(env),
        'content-type': 'application/json; charset=utf-8',
        'x-cache': 'miss',
      },
    });
  },
};
